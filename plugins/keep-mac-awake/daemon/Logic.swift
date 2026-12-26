import Foundation

/// How long a request counts after its session last rewrote it.
let staleAfter: TimeInterval = 120
let maxHoldHours = 24
let maxRequestBytes = 64

struct FileFacts {
    let isRegular: Bool
    let uid: uid_t
    let mode: mode_t
    let size: Int
}

/// A request is user input read by root: only a small private regular file of the home's own user counts.
func trustedRequest(_ file: FileFacts, homeOwner: uid_t) -> Bool {
    file.isRegular && file.uid == homeOwner && file.mode & 0o077 == 0 && file.size <= maxRequestBytes
}

func requestPid(_ name: String) -> Int32? {
    guard name.allSatisfy({ $0.isASCII && $0.isNumber }), let pid = Int32(name), pid > 1 else { return nil }
    return pid
}

/// The only thing read from a request is its hold limit, clamped to 1 to 24 hours.
func holdHours(_ text: String) -> Int {
    let parts = text.split(whereSeparator: \.isWhitespace)
    guard parts.count == 2, parts[0] == "hold", let hours = Int(parts[1]) else { return maxHoldHours }
    return min(maxHoldHours, max(1, hours))
}

struct Request {
    let pid: Int32
    let uid: uid_t
    let written: Date
    let holdHours: Int
}

func thermalWarning(_ report: String) -> Bool {
    report.range(of: #"warning level [1-9]"#, options: .regularExpression) != nil
        || report.range(of: #"(?m)CPU_Speed_Limit\s*=\s*[0-9]{1,2}\s*$"#, options: .regularExpression) != nil
}

struct Decision: Equatable {
    let hold: Bool
    let since: Date?
    let reason: String
}

func decide(requests: [Request], processOwner: (Int32) -> uid_t?, hot: Bool, since: Date?, now: Date) -> Decision {
    let live = requests.filter { now.timeIntervalSince($0.written) <= staleAfter && processOwner($0.pid) == $0.uid }
    guard let limit = live.map(\.holdHours).min() else { return Decision(hold: false, since: nil, reason: "no session working") }
    let start = since ?? now
    if hot { return Decision(hold: false, since: start, reason: "the Mac is hot") }
    if now.timeIntervalSince(start) > TimeInterval(limit * 3600) { return Decision(hold: false, since: start, reason: "held for over \(limit) hours") }
    return Decision(hold: true, since: start, reason: "session working")
}

/// Everything that touches the machine, behind a protocol so tests never change a real setting.
protocol Power {
    func sleepDisabled() -> Bool
    func setSleepDisabled(_ disabled: Bool) -> Bool
    /// Whether this helper, and no one else, turned sleep off.
    var owned: Bool { get nonmutating set }
    func hot() -> Bool
    func lidClosed() -> Bool
    func onBattery() -> Bool
    func sleepNow()
}

/// Moves the setting towards the decision, restoring only what this helper set.
func apply(_ decision: Decision, to power: Power, stopping: Bool = false, log: (String) -> Void) {
    if decision.hold {
        guard !power.sleepDisabled() else { return }
        power.owned = true
        if power.setSleepDisabled(true) {
            log("sleep disabled (\(decision.reason))")
        } else {
            power.owned = false
            log("pmset -a disablesleep 1 failed")
        }
        return
    }
    guard power.owned else { return }
    guard power.sleepDisabled() else { power.owned = false; return }
    guard power.setSleepDisabled(false) else { log("pmset -a disablesleep 0 failed"); return }
    power.owned = false
    log("sleep restored (\(decision.reason))")
    // The lid-close event has already passed, so ask for the sleep it would have caused.
    if !stopping, power.lidClosed(), power.onBattery() || power.hot() {
        log("lid closed: sleeping now")
        power.sleepNow()
    }
}
