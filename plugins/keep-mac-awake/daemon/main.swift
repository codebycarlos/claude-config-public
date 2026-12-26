import Darwin
import Foundation

let stateDirectory = "/var/db/keep-mac-awake"
let ownedPath = stateDirectory + "/owned"
let sincePath = stateDirectory + "/since"
let logPath = "/var/log/keep-mac-awake.log"

func log(_ line: String) {
    if let size = (try? FileManager.default.attributesOfItem(atPath: logPath))?[.size] as? Int, size > 1_048_576 {
        try? Data().write(to: URL(fileURLWithPath: logPath))
    }
    let data = Data("\(ISO8601DateFormatter().string(from: Date())) \(line)\n".utf8)
    if let handle = FileHandle(forWritingAtPath: logPath) {
        handle.seekToEndOfFile()
        handle.write(data)
        try? handle.close()
    } else {
        FileManager.default.createFile(atPath: logPath, contents: data, attributes: [.posixPermissions: 0o644])
    }
}

func run(_ path: String, _ arguments: [String]) -> (ok: Bool, output: String) {
    let process = Process()
    process.executableURL = URL(fileURLWithPath: path)
    process.arguments = arguments
    let pipe = Pipe()
    process.standardOutput = pipe
    process.standardError = FileHandle.nullDevice
    do { try process.run() } catch { return (false, "") }
    let data = pipe.fileHandleForReading.readDataToEndOfFile()
    process.waitUntilExit()
    return (process.terminationStatus == 0, String(data: data, encoding: .utf8) ?? "")
}

struct Mac: Power {
    func sleepDisabled() -> Bool {
        run("/usr/bin/pmset", ["-g"]).output.range(of: #"(?m)^\s*SleepDisabled\s+1"#, options: .regularExpression) != nil
    }
    func setSleepDisabled(_ disabled: Bool) -> Bool { run("/usr/bin/pmset", ["-a", "disablesleep", disabled ? "1" : "0"]).ok }
    var owned: Bool {
        get { FileManager.default.fileExists(atPath: ownedPath) }
        nonmutating set {
            if newValue { FileManager.default.createFile(atPath: ownedPath, contents: nil) }
            else { try? FileManager.default.removeItem(atPath: ownedPath) }
        }
    }
    func hot() -> Bool {
        let state = ProcessInfo.processInfo.thermalState
        return state == .serious || state == .critical || thermalWarning(run("/usr/bin/pmset", ["-g", "therm"]).output)
    }
    func lidClosed() -> Bool {
        run("/usr/sbin/ioreg", ["-r", "-k", "AppleClamshellState", "-d", "1"]).output.contains("\"AppleClamshellState\" = Yes")
    }
    func onBattery() -> Bool { run("/usr/bin/pmset", ["-g", "batt"]).output.contains("'Battery Power'") }
    func sleepNow() { _ = run("/usr/bin/pmset", ["sleepnow"]) }
}

func processOwner(_ pid: Int32) -> uid_t? {
    var info = kinfo_proc()
    var size = MemoryLayout<kinfo_proc>.stride
    var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, pid]
    guard sysctl(&mib, 4, &info, &size, nil, 0) == 0, size > 0 else { return nil }
    return info.kp_eproc.e_ucred.cr_uid
}

/// Opens without following a link or blocking on a pipe, and checks the file that was actually opened.
func readRequest(_ path: String, pid: Int32, homeOwner: uid_t) -> Request? {
    let descriptor = open(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
    guard descriptor >= 0 else { return nil }
    defer { close(descriptor) }
    var info = stat()
    guard fstat(descriptor, &info) == 0 else { return nil }
    let facts = FileFacts(isRegular: info.st_mode & S_IFMT == S_IFREG, uid: info.st_uid, mode: info.st_mode, size: Int(info.st_size))
    guard trustedRequest(facts, homeOwner: homeOwner) else { return nil }
    var buffer = [UInt8](repeating: 0, count: maxRequestBytes)
    let count = read(descriptor, &buffer, buffer.count)
    guard count >= 0 else { return nil }
    return Request(pid: pid, uid: info.st_uid, written: Date(timeIntervalSince1970: TimeInterval(info.st_mtimespec.tv_sec)),
                   holdHours: holdHours(String(decoding: buffer.prefix(count), as: UTF8.self)))
}

func requests() -> [Request] {
    var found: [Request] = []
    for user in (try? FileManager.default.contentsOfDirectory(atPath: "/Users")) ?? [] {
        let directory = "/Users/\(user)/Library/Application Support/keep-mac-awake/requests"
        var home = stat(), folder = stat()
        guard stat("/Users/\(user)", &home) == 0, lstat(directory, &folder) == 0,
              folder.st_mode & S_IFMT == S_IFDIR, folder.st_uid == home.st_uid, folder.st_mode & 0o022 == 0 else { continue }
        for name in (try? FileManager.default.contentsOfDirectory(atPath: directory)) ?? [] {
            guard let pid = requestPid(name), let request = readRequest("\(directory)/\(name)", pid: pid, homeOwner: home.st_uid) else { continue }
            found.append(request)
        }
    }
    return found
}

let mac = Mac()

func pass() {
    let found = requests()
    let since = (try? String(contentsOfFile: sincePath, encoding: .utf8)).flatMap(Double.init).map(Date.init(timeIntervalSince1970:))
    let decision = decide(requests: found, processOwner: processOwner, hot: !found.isEmpty && mac.hot(), since: since, now: Date())
    apply(decision, to: mac, log: log)
    if let start = decision.since {
        try? String(start.timeIntervalSince1970).write(toFile: sincePath, atomically: true, encoding: .utf8)
    } else {
        try? FileManager.default.removeItem(atPath: sincePath)
    }
}

try? FileManager.default.createDirectory(atPath: stateDirectory, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o755])

let stops = [SIGTERM, SIGINT].map { number in
    signal(number, SIG_IGN)
    let source = DispatchSource.makeSignalSource(signal: number, queue: .main)
    source.setEventHandler {
        apply(Decision(hold: false, since: nil, reason: "helper stopping"), to: mac, stopping: true, log: log)
        exit(0)
    }
    source.resume()
    return source
}

log("helper started")
let ticker = DispatchSource.makeTimerSource(queue: .main)
ticker.schedule(deadline: .now(), repeating: 10)
ticker.setEventHandler { pass() }
ticker.resume()
withExtendedLifetime((stops, ticker)) { dispatchMain() }
