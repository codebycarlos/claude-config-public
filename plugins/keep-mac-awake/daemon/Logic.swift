import Foundation

/// How long a request counts after its session last rewrote it.
let staleAfter: TimeInterval = 120
let maxHoldHours = 24
let maxRequestBytes = 64
/// On battery at this charge or lower, the Mac may sleep.
let batteryFloor = 20
/// How long after the Mac was last hot before it is held again.
let heatCooldown: TimeInterval = 600
/// How long without a live request before the hold limit starts again.
let restBeforeReset: TimeInterval = 600
let commandTimeout: TimeInterval = 5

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
    report.range(of: #"(?i)warning level\s*=\s*[1-9]"#, options: .regularExpression) != nil
        || report.range(of: #"(?m)CPU_Speed_Limit\s*=\s*[0-9]{1,2}\s*$"#, options: .regularExpression) != nil
}

/// The charge in percent from `pmset -g batt`, or nil when not running on battery.
func parseBatteryLevel(_ report: String) -> Int? {
    guard report.contains("'Battery Power'"), let found = report.range(of: #"[0-9]{1,3}(?=%)"#, options: .regularExpression) else { return nil }
    return Int(report[found])
}

/// Runs a command, killing it and reporting failure if it outlasts the timeout.
func runCommand(_ path: String, _ arguments: [String], timeout: TimeInterval = commandTimeout) -> (ok: Bool, output: String) {
    let process = Process()
    process.executableURL = URL(fileURLWithPath: path)
    process.arguments = arguments
    let pipe = Pipe()
    process.standardOutput = pipe
    process.standardError = FileHandle.nullDevice
    do { try process.run() } catch { return (false, "") }
    let done = DispatchSemaphore(value: 0)
    var data = Data()
    DispatchQueue.global().async {
        data = pipe.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        done.signal()
    }
    guard done.wait(timeout: .now() + timeout) == .success else {
        kill(process.processIdentifier, SIGKILL)
        return (false, "")
    }
    return (process.terminationStatus == 0, String(data: data, encoding: .utf8) ?? "")
}

/// What one pass hands to the next.
struct Memory: Codable, Equatable {
    var since: Date?
    var lastLive: Date?
    var lastHot: Date?
}

struct Decision: Equatable {
    let hold: Bool
    let memory: Memory
    let reason: String
}

func decide(requests: [Request], processOwner: (Int32) -> uid_t?, hot: Bool, battery: Int?, memory: Memory, now: Date) -> Decision {
    var memory = memory
    if let last = memory.lastLive, now.timeIntervalSince(last) > restBeforeReset { memory.since = nil }
    if hot { memory.lastHot = now }
    let live = requests.filter { now.timeIntervalSince($0.written) <= staleAfter && processOwner($0.pid) == $0.uid }
    func release(_ reason: String) -> Decision { Decision(hold: false, memory: memory, reason: reason) }
    guard let limit = live.map(\.holdHours).min() else { return release("no session working") }
    let start = memory.since ?? now
    memory.since = start
    memory.lastLive = now
    if hot { return release("the Mac is hot") }
    if let last = memory.lastHot, now.timeIntervalSince(last) < heatCooldown { return release("cooling down after heat") }
    if let battery, battery <= batteryFloor { return release("battery at \(battery)%") }
    if now.timeIntervalSince(start) > TimeInterval(limit * 3600) { return release("held for over \(limit) hours") }
    return Decision(hold: true, memory: memory, reason: "session working")
}

/// Everything that touches the machine, behind a protocol so tests never change a real setting.
protocol Power {
    /// Nil when the setting could not be read.
    func sleepDisabled() -> Bool?
    func setSleepDisabled(_ disabled: Bool) -> Bool
    /// Whether this helper, and no one else, turned sleep off.
    var owned: Bool { get nonmutating set }
    func hot() -> Bool
    func lidClosed() -> Bool
    func batteryLevel() -> Int?
    func sleepNow()
}

/// Moves the setting towards the decision, restoring only what this helper set.
func apply(_ decision: Decision, to power: Power, stopping: Bool = false, log: (String) -> Void) {
    if decision.hold {
        guard power.sleepDisabled() == false else { return }
        power.owned = true
        // Without the marker nothing would ever restore sleep.
        guard power.owned else { log("could not record ownership, sleep left alone"); return }
        if power.setSleepDisabled(true) {
            log("sleep disabled (\(decision.reason))")
        } else {
            power.owned = false
            log("pmset -a disablesleep 1 failed")
        }
        return
    }
    guard power.owned else { return }
    guard power.sleepDisabled() != false else { power.owned = false; return }
    guard power.setSleepDisabled(false) else { log("pmset -a disablesleep 0 failed"); return }
    power.owned = false
    log("sleep restored (\(decision.reason))")
    // The lid-close event has already passed, so ask for the sleep it would have caused.
    if !stopping, power.lidClosed(), power.batteryLevel() != nil || power.hot() {
        log("lid closed: sleeping now")
        power.sleepNow()
    }
}
