using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>Google's platform-tools on the person's click (ruling R37), against a fake HTTP server: only from
/// dl.google.com's repository, size and checksum from the manifest, only adb.exe, its DLLs and NOTICE taken, nothing that
/// could leave the folder, adb.exe signed by Google LLC, then pinned. Every refusal leaves nothing behind. Invented
/// archive contents; nothing is downloaded.</summary>
public sealed class AdbDownloaderTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "emberdeck-adb-download-" + Guid.NewGuid().ToString("N"));
    /// <summary>Two levels inside the test's own folder: a file that escaped the staging folder by up to three levels still
    /// lands where the test can see it.</summary>
    private readonly string _tools;

    public AdbDownloaderTests() => _tools = Path.Combine(_root, "data", "tools");

    public void Dispose() { try { Directory.Delete(_root, true); } catch (DirectoryNotFoundException) { /* never created */ } }

    private const string ArchiveName = "platform-tools_r99.0.0-win.zip";

    /// <summary>A zip with the given entries (name → content).</summary>
    private static byte[] Zip(params (string Name, string Content)[] entries)
    {
        using var memory = new MemoryStream();
        using (var zip = new ZipArchive(memory, ZipArchiveMode.Create, true))
            foreach (var (name, content) in entries)
            {
                using var stream = zip.CreateEntry(name).Open();
                stream.Write(Encoding.UTF8.GetBytes(content));
            }
        return memory.ToArray();
    }

    private static byte[] Good() => Zip(("platform-tools/adb.exe", "adb"), ("platform-tools/AdbWinApi.dll", "api"), ("platform-tools/AdbWinUsbApi.dll", "usb"),
        ("platform-tools/NOTICE.txt", "licence"), ("platform-tools/fastboot.exe", "not taken"), ("platform-tools/lib64/libc++.so", "not taken"));

    /// <summary>Google's manifest shape (namespaced elements) with the archive's size and SHA-1 (or SHA-256).</summary>
    private static string Manifest(byte[] archive, long? size = null, string? sha1 = null, string url = ArchiveName, string channel = "channel-0") =>
        $"""
        <?xml version="1.0" encoding="UTF-8" standalone="no"?>
        <sdk:sdk-repository xmlns:common="http://schemas.android.com/repository/android/common/02" xmlns:sdk="http://schemas.android.com/sdk/android/repo/repository2/03" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
          <channel id="channel-0">stable</channel>
          <remotePackage path="platform-tools-preview"><channelRef ref="channel-0"/><archives><archive><complete><size>1</size><checksum type="sha1">{new string('0', 40)}</checksum><url>platform-tools-evil-win.zip</url></complete><host-os>windows</host-os></archive></archives></remotePackage>
          <remotePackage path="platform-tools">
            <revision><major>99</major></revision>
            <channelRef ref="{channel}"/>
            <archives>
              <archive><complete><size>5</size><checksum type="sha1">{new string('1', 40)}</checksum><url>platform-tools_r99.0.0-darwin.zip</url></complete><host-os>macosx</host-os></archive>
              <archive><complete><size>{size ?? archive.Length}</size><checksum type="sha1">{sha1 ?? Convert.ToHexStringLower(SHA1.HashData(archive))}</checksum><url>{url}</url></complete><host-os>windows</host-os></archive>
            </archives>
          </remotePackage>
        </sdk:sdk-repository>
        """;

    /// <summary>The fake server: answers by address; a Func can send a redirect or an error instead.</summary>
    private sealed class FakeHttp(Func<Uri, HttpResponseMessage> answer) : HttpMessageHandler
    {
        public readonly List<Uri> Asked = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Asked.Add(request.RequestUri!);
            return Task.FromResult(answer(request.RequestUri!));
        }
    }

    private static HttpResponseMessage Ok(byte[] body) => new(HttpStatusCode.OK) { Content = new ByteArrayContent(body) };

    private FakeHttp Server(byte[] archive, string? manifest = null) => new(uri =>
        uri == AdbDownloader.ManifestUri ? Ok(Encoding.UTF8.GetBytes(manifest ?? Manifest(archive)))
        : uri.AbsoluteUri == AdbDownloader.RepositoryBase + ArchiveName ? Ok(archive)
        : new HttpResponseMessage(HttpStatusCode.NotFound));

    private AdbDownloader Downloader(HttpMessageHandler http, bool signed = true, List<string>? checkedFiles = null) =>
        new(new HttpClient(http), path => { checkedFiles?.Add(path); return signed && File.ReadAllText(path) == "adb"; }, _tools);

    /// <summary>Nothing but the finished folder (or nothing at all) is in the tools folder.</summary>
    private string[] Left() => Directory.Exists(_tools) ? Directory.GetFileSystemEntries(_tools).Select(p => Path.GetFileName(p)).ToArray() : [];

    private async Task<string> Refused(AdbDownloader downloader)
    {
        var error = await Assert.ThrowsAsync<AdbDownloadException>(() => downloader.DownloadAsync(null, CancellationToken.None));
        Assert.Empty(Left());
        return error.Code;
    }

    [Fact]
    public async Task A_good_archive_is_checked_installed_and_pinned()
    {
        var archive = Good();
        var http = Server(archive);
        var signed = new List<string>();
        var progress = new List<AdbDownloadProgress>();
        var choice = await Downloader(http, checkedFiles: signed).DownloadAsync(new Recorder(progress), CancellationToken.None);

        var folder = Path.Combine(_tools, "platform-tools");
        Assert.Equal(folder, choice.Folder);
        Assert.Equal(["platform-tools"], Left());
        Assert.Equal(["AdbWinApi.dll", "AdbWinUsbApi.dll", "NOTICE.txt", "adb.exe"], Directory.GetFiles(folder).Select(Path.GetFileName).Order(StringComparer.Ordinal));
        // Pinned: the SHA-256 of exactly the three files AdbLocator checks before every start.
        Assert.Equal(Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes("adb"))), choice.Sha256["adb.exe"]);
        Assert.Equal(3, choice.Sha256.Count);
        Assert.Equal(AdbLocator.AdbVerdict.Ok, new AdbLocator(null, folder).Verify(choice, out _));
        // The signature was checked on the extracted adb.exe before anything else used it.
        Assert.Single(signed);
        // Only Google's repository was asked, manifest first.
        Assert.Equal([AdbDownloader.ManifestUri.AbsoluteUri, AdbDownloader.RepositoryBase + ArchiveName], http.Asked.Select(u => u.AbsoluteUri));
        Assert.Equal(archive.Length, progress[^1].Done);
        Assert.Equal(archive.Length, progress[^1].Total);

        // Loading again (the update) replaces the folder in one step.
        await Downloader(Server(archive)).DownloadAsync(null, CancellationToken.None);
        Assert.Equal(["platform-tools"], Left());
    }

    [Fact]
    public async Task A_wrong_checksum_or_size_is_refused_and_nothing_stays()
    {
        var archive = Good();
        Assert.Equal("checksum", await Refused(Downloader(Server(archive, Manifest(archive, sha1: new string('a', 40))))));
        Assert.Equal("size", await Refused(Downloader(Server(archive, Manifest(archive, size: archive.Length + 1)))));
        Assert.Equal("size", await Refused(Downloader(Server(archive, Manifest(archive, size: archive.Length - 1)))));
        // A broken or unexpected manifest.
        Assert.Equal("manifest", await Refused(Downloader(Server(archive, "<not-xml"))));
        Assert.Equal("manifest", await Refused(Downloader(Server(archive, Manifest(archive, channel: "channel-3")))));
        Assert.Equal("manifest", await Refused(Downloader(Server(archive, Manifest(archive, url: "../evil.zip")))));
        Assert.Equal("manifest", await Refused(Downloader(Server(archive, Manifest(archive, url: "https://example.com/platform-tools.zip")))));
        Assert.Equal("manifest", await Refused(Downloader(Server(archive, "<!DOCTYPE x [<!ENTITY e SYSTEM \"file:///c:/windows/win.ini\">]><x>&e;</x>"))));
    }

    [Fact]
    public async Task A_redirect_to_another_host_is_refused_one_within_the_repository_is_followed()
    {
        var archive = Good();
        var foreign = new FakeHttp(uri => uri == AdbDownloader.ManifestUri ? Ok(Encoding.UTF8.GetBytes(Manifest(archive)))
            : new HttpResponseMessage(HttpStatusCode.Found) { Headers = { Location = new Uri("https://downloads.example.com/" + ArchiveName) } });
        Assert.Equal("redirect", await Refused(Downloader(foreign)));
        Assert.DoesNotContain(foreign.Asked, u => u.Host != "dl.google.com");
        // Also plain http on Google's own host.
        var plain = new FakeHttp(uri => uri == AdbDownloader.ManifestUri
            ? new HttpResponseMessage(HttpStatusCode.MovedPermanently) { Headers = { Location = new Uri("http://dl.google.com/android/repository/repository2-3.xml") } }
            : new HttpResponseMessage(HttpStatusCode.NotFound));
        Assert.Equal("redirect", await Refused(Downloader(plain)));

        var inside = new FakeHttp(uri => uri == AdbDownloader.ManifestUri ? Ok(Encoding.UTF8.GetBytes(Manifest(archive)))
            : uri.AbsolutePath.EndsWith(ArchiveName, StringComparison.Ordinal) && uri.AbsolutePath.Contains("/mirror/", StringComparison.Ordinal) ? Ok(archive)
            : new HttpResponseMessage(HttpStatusCode.TemporaryRedirect) { Headers = { Location = new Uri("/android/repository/mirror/" + ArchiveName, UriKind.Relative) } });
        await Downloader(inside).DownloadAsync(null, CancellationToken.None);
        Assert.Equal(["platform-tools"], Left());
    }

    [Theory]
    [InlineData("../adb.exe")]
    [InlineData("platform-tools/../../adb.exe")]
    [InlineData("/platform-tools/adb.exe")]
    [InlineData("C:/Windows/adb.exe")]
    [InlineData("platform-tools\\..\\adb.exe")]
    public async Task An_entry_that_could_leave_the_folder_refuses_the_archive(string entry)
    {
        var archive = Zip(("platform-tools/adb.exe", "adb"), ("platform-tools/AdbWinApi.dll", "api"), ("platform-tools/AdbWinUsbApi.dll", "usb"), (entry, "escape"));
        Assert.Equal("archive", await Refused(Downloader(Server(archive))));
        // Finding A3-6: no file anywhere in the test's own folders (the staging folder sits three levels inside), and none
        // where an absolute name points.
        Assert.Empty(Directory.Exists(_root) ? Directory.GetFiles(_root, "*", SearchOption.AllDirectories) : []);
        foreach (var target in new[] { Path.GetFullPath("/platform-tools/adb.exe"), Path.Combine(Path.GetPathRoot(Environment.SystemDirectory)!, "Windows", "adb.exe") })
            Assert.False(File.Exists(target) && File.ReadAllText(target) == "escape", target);
    }

    [Fact]
    public async Task A_missing_or_foreign_signature_or_missing_files_are_refused()
    {
        Assert.Equal("signature", await Refused(Downloader(Server(Good()), signed: false)));
        // Signed check sees another adb.exe (a foreign signer in the fake: content not "adb").
        var other = Zip(("platform-tools/adb.exe", "someone else's"), ("platform-tools/AdbWinApi.dll", "api"), ("platform-tools/AdbWinUsbApi.dll", "usb"));
        Assert.Equal("signature", await Refused(Downloader(Server(other))));
        var incomplete = Zip(("platform-tools/adb.exe", "adb"), ("platform-tools/AdbWinApi.dll", "api"));
        Assert.Equal("archive", await Refused(Downloader(Server(incomplete))));
        Assert.Equal("archive", await Refused(Downloader(Server(Encoding.UTF8.GetBytes("not a zip at all")))));
    }

    [Fact]
    public async Task Offline_and_cancelled_say_so_and_leave_nothing()
    {
        var offline = new FakeHttp(_ => throw new HttpRequestException("no route"));
        Assert.Equal("offline", await Refused(Downloader(offline)));
        using var cancel = new CancellationTokenSource();
        var archive = Good();
        var slow = new FakeHttp(uri => { if (uri != AdbDownloader.ManifestUri) cancel.Cancel(); return uri == AdbDownloader.ManifestUri ? Ok(Encoding.UTF8.GetBytes(Manifest(archive))) : Ok(archive); });
        var error = await Assert.ThrowsAsync<AdbDownloadException>(() => Downloader(slow).DownloadAsync(null, cancel.Token));
        Assert.Equal("cancelled", error.Code);
        Assert.Empty(Left());
    }

    /// <summary>A response body that hands out the first bytes and then fails as a dropped connection does.</summary>
    private sealed class DroppingStream(byte[] data, int before, Exception failure) : Stream
    {
        private int _at;
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => _at; set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        public override int Read(byte[] buffer, int offset, int count)
        {
            if (_at >= before) throw failure;
            var n = Math.Min(count, before - _at);
            Array.Copy(data, _at, buffer, offset, n);
            _at += n;
            return n;
        }
    }

    private static HttpResponseMessage Dropping(byte[] body, Exception failure)
    {
        var content = new StreamContent(new DroppingStream(body, body.Length / 2, failure));
        content.Headers.ContentLength = body.Length;
        return new HttpResponseMessage(HttpStatusCode.OK) { Content = content };
    }

    public static TheoryData<string> Drops => ["reset", "ended"];

    [Theory]
    [MemberData(nameof(Drops))]
    public async Task A_connection_that_drops_midway_is_offline_not_disk(string kind)
    {
        Exception Failure() => kind == "reset"
            ? new IOException("connection reset", new System.Net.Sockets.SocketException(10054))
            : new HttpIOException(HttpRequestError.ResponseEnded);
        var archive = Good();
        // While the archive streams in.
        var archiveDrop = new FakeHttp(uri => uri == AdbDownloader.ManifestUri ? Ok(Encoding.UTF8.GetBytes(Manifest(archive))) : Dropping(archive, Failure()));
        Assert.Equal("offline", await Refused(Downloader(archiveDrop)));
        // While the manifest streams in.
        var manifestDrop = new FakeHttp(_ => Dropping(Encoding.UTF8.GetBytes(Manifest(archive)), Failure()));
        Assert.Equal("offline", await Refused(Downloader(manifestDrop)));
    }

    /// <summary>Finding A3-7: a zip bomb. A taken file that unpacks to one byte more than the limit (a small archive of
    /// zeros) is stopped while it unpacks (the bytes are counted, a stated size is not trusted), and nothing stays.</summary>
    [Fact]
    public async Task A_file_that_unpacks_beyond_the_limit_refuses_the_archive()
    {
        using var memory = new MemoryStream();
        using (var zip = new ZipArchive(memory, ZipArchiveMode.Create, true))
        {
            foreach (var (name, content) in new[] { ("platform-tools/AdbWinApi.dll", "api"), ("platform-tools/AdbWinUsbApi.dll", "usb") })
            {
                using var small = zip.CreateEntry(name).Open();
                small.Write(Encoding.UTF8.GetBytes(content));
            }
            using var stream = zip.CreateEntry("platform-tools/adb.exe", CompressionLevel.SmallestSize).Open();
            var zeros = new byte[1024 * 1024];
            for (var i = 0; i < AdbDownloader.MaxFileBytes / zeros.Length; i++) stream.Write(zeros);
            stream.Write(zeros, 0, 1);
        }
        var bomb = memory.ToArray();
        Assert.True(bomb.Length < 1024 * 1024, $"{bomb.Length} bytes");
        Assert.Equal("archive", await Refused(Downloader(Server(bomb))));
    }

    [Fact]
    public async Task A_file_twice_in_the_archive_refuses_it()
    {
        var twice = Zip(("platform-tools/adb.exe", "adb"), ("platform-tools/AdbWinApi.dll", "api"), ("platform-tools/AdbWinUsbApi.dll", "usb"), ("platform-tools/adb.exe", "adb"));
        Assert.Equal("archive", await Refused(Downloader(Server(twice))));
    }

    [Fact]
    public async Task Adb_cannot_be_swapped_while_its_signature_is_checked_and_the_pin_is_of_what_was_checked()
    {
        var archive = Good();
        var swapped = false;
        var downloader = new AdbDownloader(new HttpClient(Server(archive)), path =>
        {
            // Another program tries to put a different adb.exe in place during the check.
            try { File.WriteAllText(path, "swapped"); swapped = true; }
            catch (IOException) { /* held: refused */ }
            return File.ReadAllText(path) == "adb";
        }, _tools);
        var choice = await downloader.DownloadAsync(null, CancellationToken.None);
        Assert.False(swapped);
        Assert.Equal(Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes("adb"))), choice.Sha256["adb.exe"]);
    }

    /// <summary>The shape of Google's live repository2-3.xml: two platform-tools packages, the preview (channel-2, preview
    /// licence) listed before the stable one (channel-0); each archive may name a host architecture.</summary>
    private static byte[] LiveShape(string stableArchives) => Encoding.UTF8.GetBytes($"""
        <?xml version="1.0" encoding="UTF-8" standalone="no"?>
        <sdk:sdk-repository xmlns:common="http://schemas.android.com/repository/android/common/02" xmlns:generic="http://schemas.android.com/repository/android/generic/02" xmlns:sdk="http://schemas.android.com/sdk/android/repo/repository2/03" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
          <license id="android-sdk-license" type="text">Terms</license>
          <license id="android-sdk-preview-license" type="text">Preview terms</license>
          <channel id="channel-0">stable</channel>
          <channel id="channel-1">beta</channel>
          <channel id="channel-2">dev</channel>
          <channel id="channel-3">canary</channel>
          <remotePackage path="platform-tools">
            <type-details xsi:type="generic:genericDetailsType"/>
            <revision><major>99</major><minor>1</minor><micro>0</micro><preview>1</preview></revision>
            <display-name>Android SDK Platform-Tools</display-name>
            <uses-license ref="android-sdk-preview-license"/>
            <channelRef ref="channel-2"/>
            <archives><archive><complete><size>8200000</size><checksum type="sha1">{new string('2', 40)}</checksum><url>platform-tools_r99.1.0-rc1-win.zip</url></complete><host-os>windows</host-os></archive></archives>
          </remotePackage>
          <remotePackage path="platform-tools">
            <type-details xsi:type="generic:genericDetailsType"/>
            <revision><major>99</major><minor>0</minor><micro>0</micro></revision>
            <display-name>Android SDK Platform-Tools</display-name>
            <uses-license ref="android-sdk-license"/>
            <channelRef ref="channel-0"/>
            <archives>{stableArchives}</archives>
          </remotePackage>
        </sdk:sdk-repository>
        """);

    private static string Archive(string url, string? arch, char checksum = '0') =>
        $"<archive><complete><size>8188601</size><checksum type=\"sha1\">{new string(checksum, 40)}</checksum><url>{url}</url></complete><host-os>windows</host-os>{(arch == null ? "" : $"<host-arch>{arch}</host-arch>")}</archive>";

    [Fact]
    public void The_stable_package_is_chosen_over_a_preview_listed_first_and_x64_or_no_architecture_over_arm()
    {
        var stable = AdbDownloader.Package(LiveShape(Archive("platform-tools_r99.0.0-win.zip", null)));
        Assert.Equal(AdbDownloader.RepositoryBase + "platform-tools_r99.0.0-win.zip", stable.Url.AbsoluteUri);
        Assert.Equal(8_188_601, stable.Size);
        Assert.Equal(new string('0', 40), stable.Checksum);

        var x64 = AdbDownloader.Package(LiveShape(Archive("platform-tools_r99.0.0-win-arm64.zip", "aarch64", 'a') + Archive("platform-tools_r99.0.0-win-x64.zip", "x64", 'b')));
        Assert.Equal(AdbDownloader.RepositoryBase + "platform-tools_r99.0.0-win-x64.zip", x64.Url.AbsoluteUri);
        var plain = AdbDownloader.Package(LiveShape(Archive("platform-tools_r99.0.0-win-arm64.zip", "aarch64", 'a') + Archive("platform-tools_r99.0.0-win.zip", null, 'b')));
        Assert.Equal(AdbDownloader.RepositoryBase + "platform-tools_r99.0.0-win.zip", plain.Url.AbsoluteUri);
        // Only an archive for another architecture: none for this PC.
        Assert.Equal("manifest", Assert.Throws<AdbDownloadException>(() => AdbDownloader.Package(LiveShape(Archive("platform-tools_r99.0.0-win-arm64.zip", "aarch64")))).Code);
    }

    private sealed class Recorder(List<AdbDownloadProgress> into) : IProgress<AdbDownloadProgress>
    {
        public void Report(AdbDownloadProgress value) => into.Add(value);
    }
}
