using System;
using System.Runtime.InteropServices;
using System.Security.Cryptography.X509Certificates;

namespace EmberDeck.Services;

/// <summary>
/// Strict Authenticode checks: a valid Windows signature (WinVerifyTrust) by exactly the expected signer, compared by the
/// certificate's organisation (O) and common name (CN) attributes, never by the subject text. The setup runs downloads
/// only with them (WebView2 from Microsoft, PawnIO from its author); the updater requires the publisher of the running
/// copy once EmberDeck is code-signed (UpdateService). Shared source: compiled into the app and the .NET Framework
/// setup, so no newer library APIs.
/// </summary>
internal static class Authenticode
{
    internal const string OrganizationOid = "2.5.4.10", CommonNameOid = "2.5.4.3";

    /// <summary>Passes a certificate only when its O and CN are exactly these (null: the certificate has no such
    /// attribute). A quoted organisation such as O="Contoso, O=Microsoft Corporation, CN=Microsoft Corporation" is one
    /// value and does not pass; splitting the subject text at commas would have let it through.</summary>
    internal static Func<X509Certificate, bool> Signer(string? organization, string commonName) => certificate =>
        SubjectAttribute(certificate, OrganizationOid) == organization && SubjectAttribute(certificate, CommonNameOid) == commonName;

    /// <summary>
    /// Valid Authenticode signature by a signer that passes <paramref name="signerOk"/>. With
    /// <paramref name="checkRevocation"/> revocation is checked for the whole chain except the root (a revoked
    /// certificate fails, and so does a check whose revocation servers cannot be reached); without it the chain must
    /// still reach a root Windows trusts, and nothing is fetched from the network.
    /// </summary>
    internal static bool SignedBy(string path, Func<X509Certificate, bool> signerOk, bool checkRevocation = true)
    {
        var file = new WinTrustFileInfo { StructSize = (uint)Marshal.SizeOf(typeof(WinTrustFileInfo)), FilePath = path };
        var filePointer = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(WinTrustFileInfo)));
        try
        {
            Marshal.StructureToPtr(file, filePointer, false);
            // UiChoice 2 = no UI; UnionChoice 1 = file. RevocationChecks 1 = WTD_REVOKE_WHOLECHAIN with ProvFlags 0x80 =
            // WTD_REVOCATION_CHECK_CHAIN_EXCLUDE_ROOT; otherwise 0 = none with 0x1000 = WTD_CACHE_ONLY_URL_RETRIEVAL.
            var data = new WinTrustData
            {
                StructSize = (uint)Marshal.SizeOf(typeof(WinTrustData)), UiChoice = 2, RevocationChecks = checkRevocation ? 1u : 0u, UnionChoice = 1,
                FileInfo = filePointer, StateAction = 0, ProvFlags = checkRevocation ? 0x80u : 0x1000u,
            };
            var action = new Guid("00AAC56B-CD44-11d0-8CC2-00C04FC295EE"); // WINTRUST_ACTION_GENERIC_VERIFY_V2
            if (WinVerifyTrust(IntPtr.Zero, ref action, ref data) != 0) return false;
        }
        finally { Marshal.FreeHGlobal(filePointer); }
        try
        {
#pragma warning disable SYSLIB0057 // CreateFromSignedFile is the only API that reads the Authenticode signer on .NET Framework too.
            using var signer = X509Certificate.CreateFromSignedFile(path);
#pragma warning restore SYSLIB0057
            return signerOk(signer);
        }
        catch (System.Security.Cryptography.CryptographicException) { return false; }
    }

    /// <summary>Organisation and common name of the signer when <paramref name="path"/> carries a valid signature that
    /// reaches a trusted root (revocation from the local cache only, so this never waits for the network); null when the
    /// file is missing, unsigned or not trusted, or the signer has no common name.</summary>
    internal static (string? Organization, string CommonName)? ValidSigner(string? path)
    {
        if (string.IsNullOrEmpty(path) || !System.IO.File.Exists(path)) return null;
        (string? Organization, string CommonName)? found = null;
        SignedBy(path!, certificate =>
        {
            var name = SubjectAttribute(certificate, CommonNameOid);
            if (name == null) return false;
            found = (SubjectAttribute(certificate, OrganizationOid), name);
            return true;
        }, checkRevocation: false);
        return found;
    }

    /// <summary>The value of a subject attribute (by OID) of the certificate, or null if it has none (CertGetNameString,
    /// CERT_NAME_ATTR_TYPE: the attribute itself, not a parsed text form).</summary>
    internal static string? SubjectAttribute(X509Certificate certificate, string oid)
    {
        var oidPointer = Marshal.StringToHGlobalAnsi(oid);
        try
        {
            var size = CertGetNameString(certificate.Handle, 3, 0, oidPointer, null, 0); // CERT_NAME_ATTR_TYPE
            if (size <= 1) return null;
            var name = new char[size];
            var written = CertGetNameString(certificate.Handle, 3, 0, oidPointer, name, size);
            return written <= 1 ? null : new string(name, 0, (int)written - 1);
        }
        finally { Marshal.FreeHGlobal(oidPointer); }
    }

    [DllImport("crypt32.dll", EntryPoint = "CertGetNameStringW", CharSet = CharSet.Unicode)]
    private static extern uint CertGetNameString(IntPtr certificate, uint type, uint flags, IntPtr typePara, [Out] char[]? name, uint size);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] private struct WinTrustFileInfo { public uint StructSize; [MarshalAs(UnmanagedType.LPWStr)] public string FilePath; public IntPtr File; public IntPtr KnownSubject; }
    [StructLayout(LayoutKind.Sequential)] private struct WinTrustData { public uint StructSize; public IntPtr PolicyCallbackData, SipClientData; public uint UiChoice, RevocationChecks, UnionChoice; public IntPtr FileInfo; public uint StateAction; public IntPtr StateData; public IntPtr UrlReference; public uint ProvFlags, UiContext; public IntPtr SignatureSettings; }
    [DllImport("wintrust.dll", CharSet = CharSet.Unicode)] private static extern int WinVerifyTrust(IntPtr window, ref Guid action, ref WinTrustData data);
}
