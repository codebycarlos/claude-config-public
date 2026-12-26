import Foundation

final class FakePower: Power {
    var disabled = false, owned = false, isHot = false, closed = false, battery = false, fails = false, slept = 0
    func sleepDisabled() -> Bool { disabled }
    func setSleepDisabled(_ value: Bool) -> Bool { if !fails { disabled = value }; return !fails }
    func hot() -> Bool { isHot }
    func lidClosed() -> Bool { closed }
    func onBattery() -> Bool { battery }
    func sleepNow() { slept += 1 }
}

var failures = 0
func check(_ ok: Bool, _ name: String) {
    if !ok { failures += 1; print("FAIL \(name)") }
}

@main struct Tests {
    static func main() {
        let now = Date(timeIntervalSince1970: 1_000_000)
        func request(age: TimeInterval = 0, hours: Int = 24) -> Request { Request(pid: 50, uid: 501, written: now - age, holdHours: hours) }
        func run(_ requests: [Request], owner: uid_t? = 501, hot: Bool = false, since: Date? = nil) -> Decision {
            decide(requests: requests, processOwner: { _ in owner }, hot: hot, since: since, now: now)
        }
        check(run([request()]).hold, "live request holds")
        check(!run([]).hold, "no request releases")
        check(!run([request(age: 121)]).hold, "stale releases")
        check(!run([request()], owner: nil).hold, "dead pid releases")
        check(!run([request()], owner: 502).hold, "another user's pid releases")
        check(!run([request()], hot: true).hold, "heat releases")
        check(run([request()], since: now - 23 * 3600).hold, "inside 24 hours")
        check(!run([request()], since: now - 25 * 3600).hold, "over 24 hours")
        check(!run([request(), request(hours: 1)], since: now - 7200).hold, "shortest limit wins")

        let good = FileFacts(isRegular: true, uid: 501, mode: 0o100600, size: 8)
        check(trustedRequest(good, homeOwner: 501), "private own file")
        check(!trustedRequest(good, homeOwner: 502), "wrong owner")
        check(!trustedRequest(FileFacts(isRegular: true, uid: 501, mode: 0o100644, size: 8), homeOwner: 501), "readable by others")
        check(!trustedRequest(FileFacts(isRegular: false, uid: 501, mode: 0o600, size: 8), homeOwner: 501), "not regular")
        check(!trustedRequest(FileFacts(isRegular: true, uid: 501, mode: 0o100600, size: 65), homeOwner: 501), "too big")
        check(requestPid("123") == 123 && requestPid("1") == nil && requestPid(".123") == nil && requestPid("-5") == nil, "pid names")
        check(holdHours("hold 3\n") == 3 && holdHours("hold 99") == 24 && holdHours("hold 0") == 1 && holdHours("$(rm)") == 24, "hold hours")
        check(thermalWarning("CPU_Speed_Limit = 70") && !thermalWarning("CPU_Speed_Limit = 100") && !thermalWarning("No thermal warning level has been recorded"), "therm report")

        let hold = Decision(hold: true, since: nil, reason: "")
        let release = Decision(hold: false, since: nil, reason: "")
        let power = FakePower()
        power.disabled = true
        apply(hold, to: power, log: { _ in })
        apply(release, to: power, log: { _ in })
        check(power.disabled && !power.owned, "another's setting is left alone")
        power.disabled = false
        apply(hold, to: power, log: { _ in })
        check(power.disabled && power.owned, "sets and owns")
        power.closed = true
        power.battery = true
        apply(release, to: power, log: { _ in })
        check(!power.disabled && !power.owned && power.slept == 1, "restores and sleeps with the lid shut on battery")
        power.battery = false
        apply(hold, to: power, log: { _ in })
        apply(release, to: power, log: { _ in })
        check(power.slept == 1, "cool on charger does not force sleep")
        apply(hold, to: power, log: { _ in })
        power.isHot = true
        apply(release, to: power, log: { _ in })
        check(power.slept == 2, "hot with the lid shut sleeps")
        power.fails = true
        apply(hold, to: power, log: { _ in })
        check(!power.owned, "a failed set is not owned")

        print(failures == 0 ? "all passed" : "\(failures) failed")
        exit(failures == 0 ? 0 : 1)
    }
}
