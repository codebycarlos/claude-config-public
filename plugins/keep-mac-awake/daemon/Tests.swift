import Foundation

final class FakePower: Power {
    var disabled = false, isHot = false, closed = false, fails = false, unreadable = false, ownedFails = false, slept = 0
    var battery: Int?
    private var marker = false
    var owned: Bool {
        get { marker }
        set { marker = newValue && !ownedFails }
    }
    func sleepDisabled() -> Bool? { unreadable ? nil : disabled }
    func setSleepDisabled(_ value: Bool) -> Bool { if !fails { disabled = value }; return !fails }
    func hot() -> Bool { isHot }
    func lidClosed() -> Bool { closed }
    func batteryLevel() -> Int? { battery }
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
        func run(_ requests: [Request], owner: uid_t? = 501, hot: Bool = false, battery: Int? = nil, since: Date? = nil, memory: Memory = Memory()) -> Decision {
            var memory = memory
            if let since { memory = Memory(since: since, lastLive: now - 10) }
            return decide(requests: requests, processOwner: { _ in owner }, hot: hot, battery: battery, memory: memory, now: now)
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

        check(!run([request()], battery: 20).hold, "battery floor releases")
        check(run([request()], battery: 21).hold, "battery above the floor holds")
        check(!run([request()], memory: Memory(lastHot: now - 60)).hold, "no hold right after heat")
        check(run([request()], memory: Memory(lastHot: now - 601)).hold, "holds after cooling down")
        check(run([], hot: true).memory.lastHot == now, "heat is remembered")
        let old = now - 25 * 3600
        let pause = run([], memory: Memory(since: old, lastLive: now - 10))
        check(!run([request()], memory: pause.memory).hold, "a short gap keeps the limit")
        check(run([request()], memory: Memory(since: old, lastLive: now - 601)).hold, "a rest resets the limit")

        check(thermalWarning("Thermal Warning Level = 5") && thermalWarning("Performance Warning Level = 10") && !thermalWarning("Thermal Warning Level = 0"), "warning level")
        check(parseBatteryLevel("Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t19%; discharging") == 19, "battery level")
        check(parseBatteryLevel("Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t19%; charging") == nil, "charger has no level")
        check(runCommand("/bin/echo", ["hi"]).output == "hi\n", "command output")
        let began = Date()
        check(!runCommand("/bin/sleep", ["5"], timeout: 0.2).ok && Date().timeIntervalSince(began) < 3, "hung command times out")

        let good = FileFacts(isRegular: true, uid: 501, mode: 0o100600, size: 8)
        check(trustedRequest(good, homeOwner: 501), "private own file")
        check(!trustedRequest(good, homeOwner: 502), "wrong owner")
        check(!trustedRequest(FileFacts(isRegular: true, uid: 501, mode: 0o100644, size: 8), homeOwner: 501), "readable by others")
        check(!trustedRequest(FileFacts(isRegular: false, uid: 501, mode: 0o600, size: 8), homeOwner: 501), "not regular")
        check(!trustedRequest(FileFacts(isRegular: true, uid: 501, mode: 0o100600, size: 65), homeOwner: 501), "too big")
        check(requestPid("123") == 123 && requestPid("1") == nil && requestPid(".123") == nil && requestPid("-5") == nil, "pid names")
        check(holdHours("hold 3\n") == 3 && holdHours("hold 99") == 24 && holdHours("hold 0") == 1 && holdHours("$(rm)") == 24, "hold hours")
        check(thermalWarning("CPU_Speed_Limit = 70") && !thermalWarning("CPU_Speed_Limit = 100") && !thermalWarning("No thermal warning level has been recorded"), "therm report")

        let hold = Decision(hold: true, memory: Memory(), reason: "")
        let release = Decision(hold: false, memory: Memory(), reason: "")
        let power = FakePower()
        power.disabled = true
        apply(hold, to: power, log: { _ in })
        apply(release, to: power, log: { _ in })
        check(power.disabled && !power.owned, "another's setting is left alone")
        power.disabled = false
        apply(hold, to: power, log: { _ in })
        check(power.disabled && power.owned, "sets and owns")
        power.closed = true
        power.battery = 80
        apply(release, to: power, log: { _ in })
        check(!power.disabled && !power.owned && power.slept == 1, "restores and sleeps with the lid shut on battery")
        power.battery = nil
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

        let blind = FakePower()
        apply(hold, to: blind, log: { _ in })
        blind.unreadable = true
        apply(release, to: blind, log: { _ in })
        check(!blind.disabled && !blind.owned, "an unreadable setting is still restored")
        let unmarked = FakePower()
        unmarked.ownedFails = true
        apply(hold, to: unmarked, log: { _ in })
        check(!unmarked.disabled, "no hold without the ownership marker")

        print(failures == 0 ? "all passed" : "\(failures) failed")
        exit(failures == 0 ? 0 : 1)
    }
}
