using System;
using System.Collections.Generic;
using System.Linq;

namespace EmberDeck.Setup;

/// <summary>
/// Where an install button of the setup window leads (pure; linked into the tests). A new installation installs only
/// after the usage page's own main button: the choice – and with it the firewall rule an installation for all users
/// adds for phones and tablets – is always seen, whichever way the person came (welcome, options, the Smart App Control
/// note and guide, the confirmation, "Nur für mich installieren" after a declined prompt). With a phone or tablet in
/// the choice that button says "Weiter" and the rights page ("Was darf ein Handy oder Tablet?") follows, with its own
/// "Installieren". The protection pages ask their own question first ("Trotzdem installieren" → the small dialog), an
/// update keeps the usage and the rights it has and asks neither.
/// </summary>
public static class SetupFlow
{
    /// <summary>The main button pressed: on the welcome or options page, on the usage page, on the rights page, on the
    /// protection note, in the guide, "Ja, installieren" in the confirmation, "Nur für mich installieren" on the
    /// error page.</summary>
    public enum Button { Welcome, Usage, Rights, Notice, Guide, Confirm, UserInstall }

    /// <summary>What comes next: the usage page, the rights page, the protection note, the confirmation, or the
    /// installation.</summary>
    public enum Step { Usage, Rights, Notice, Confirm, Install }

    /// <param name="usageConfirmed">The usage page's own button was pressed (set by the caller before asking for it).</param>
    /// <param name="protectionNeeded">Smart App Control on or evaluating for an unsigned setup.</param>
    /// <param name="protectionConfirmed">"Ja, installieren" was pressed (set by the caller before asking for it).</param>
    /// <param name="rightsNeeded">The usage includes phones and tablets (DeviceRightsChoice.Needed).</param>
    /// <param name="rightsConfirmed">The rights page's own button was pressed (set by the caller before asking for it).</param>
    public static Step Next(Button button, bool newInstall, bool usageConfirmed, bool protectionNeeded, bool protectionConfirmed,
        bool rightsNeeded = false, bool rightsConfirmed = false)
    {
        var protectionOpen = protectionNeeded && !protectionConfirmed;
        if (protectionOpen && (button == Button.Notice || button == Button.Guide)) return Step.Confirm;
        if (newInstall && !usageConfirmed) return Step.Usage;
        if (newInstall && rightsNeeded && !rightsConfirmed) return Step.Rights;
        if (button == Button.Confirm || button == Button.UserInstall) return Step.Install;
        return protectionOpen ? Step.Notice : Step.Install;
    }
}

/// <summary>
/// What the last page of a new installation offers (pure; linked into the tests): three boxes, all ticked in advance –
/// start and set EmberDeck up now, start it with Windows, send the anonymous usage numbers. Only its "Fertig" does what
/// they show; closing the window does nothing of it. An update or a repair has no such page and changes none of this, and
/// the engine alone (a silent installation, the updater) decides nothing of it either.
/// </summary>
public sealed class FinishPlan
{
    /// <summary>EmberDeck opens with its own setup; over kept data it opens with the dashboards that are there.</summary>
    public bool SetsUp { get; private set; }
    /// <summary>The box "Mit Windows starten" is shown.</summary>
    public bool OfferAutostart { get; private set; }
    /// <summary>It is ticked: for a new installation always, over kept data only when the autostart is on already.</summary>
    public bool AutostartOn { get; private set; }
    /// <summary>The box "Anonyme Nutzungszahlen senden" is shown (then always ticked in advance).</summary>
    public bool OfferUsage { get; private set; }

    /// <param name="keptData">The data folder holds an earlier EmberDeck's data (ConsentStep.HasData): its decision about
    /// the usage numbers stays as it is – without one EmberDeck asks its question – and nothing is switched on.</param>
    /// <param name="ownAccount">Setup runs as the person at the screen (Engine.OwnAccount). Started with somebody else's
    /// administrator account it would write the autostart and the decision for that account: then it offers neither, and
    /// EmberDeck asks both itself.</param>
    /// <param name="autostartNow">This account has EmberDeck's autostart entry already.</param>
    public static FinishPlan For(bool keptData, bool ownAccount, bool autostartNow) => new()
    {
        SetsUp = !(ownAccount && keptData),
        OfferAutostart = ownAccount,
        AutostartOn = ownAccount && (!keptData || autostartNow),
        OfferUsage = ownAccount && !keptData,
    };
}

/// <summary>
/// "Was darf ein Handy oder Tablet?": the three answers of the rights page (the app's own simple choice, devices/
/// RightsPart.tsx), the rows of the third one in the order of the rights model (the words of the app's rights), all on by
/// default, and the token list the setup leaves for EmberDeck's first start (HKCU\Software\EmberDeck, "DeviceRights"; the
/// app reads it with RemoteDefaults.FromSetupTokens). Pure; linked into the tests.
/// </summary>
public static class DeviceRightsChoice
{
    // A plain class: the setup front end targets .NET Framework 4.8 (no records).
    public sealed class Item
    {
        public Item(string token, string german, string english, string germanDetail, string englishDetail, bool isDefault = true)
        { Token = token; German = german; English = english; GermanDetail = germanDetail; EnglishDetail = englishDetail; Default = isDefault; }
        public string Token { get; }
        public string German { get; }
        public string English { get; }
        public string GermanDetail { get; }
        public string EnglishDetail { get; }
        public bool Default { get; }
        public string Title(bool english) => english ? English : German;
        public string Detail(bool english) => english ? EnglishDetail : GermanDetail;
    }

    /// <summary>The rows, in the order of the tokens ("control" first: every other right but "data" needs it; "launch"
    /// is the tier above it).</summary>
    public static readonly IReadOnlyList<Item> Items = new[]
    {
        new Item("control", "Bedienen", "Control",
            "Musik, Lautstärke, Audiogerät, Sleep-Timer, Smart Home, Aufgaben und Notizen", "Music, volume, audio device, sleep timer, smart home, tasks and notes"),
        new Item("haScripts", "Home-Assistant-Skripte und Szenen", "Home Assistant scripts and scenes",
            "Skripte und Szenen aus den Smart-Home-Kacheln", "Scripts and scenes from the smart home tiles"),
        new Item("launch", "Programme und Shortcuts starten", "Start programs and shortcuts",
            "Alle Shortcut-Arten, eigene Widgets, Spiele, Musik-Apps, Steam", "Every kind of shortcut, custom widgets, games, music apps, Steam"),
        new Item("pcActions", "PC-Aktionen", "PC actions",
            "Sperren, Energie sparen, Abmelden, Neustart, Herunterfahren, EmberDeck aktualisieren",
            "Lock, displays off, sleep, hibernate, sign out, restart, shut down, update EmberDeck"),
        new Item("pcControl", "PC-Steuerung", "PC controls",
            "Helligkeit, „Nicht stören“, Energieplan, OLED-Schutz, Küchentimer, Fensterwechsler, HDR, Aufnahme",
            "Brightness, “Do not disturb”, power plan, OLED protection, kitchen timer, window switcher, HDR, capture"),
        new Item("discord", "Discord bedienen", "Control Discord",
            "Mikrofon, Ton, Server und Sprachkanäle ansehen, beitreten oder verlassen", "Microphone, sound, browse servers and voice channels, join or leave"),
        new Item("approvals", "KI-Freigaben", "AI approvals",
            "Anfragen von Claude Code und Codex annehmen oder ablehnen", "Allow or deny requests from Claude Code and Codex"),
        new Item("files", "Dateien an den PC senden", "Send files to the PC",
            "Fotos und andere Dateien in einen eigenen Ordner", "Photos and other files into a folder of their own"),
        new Item("data", "Alle Datenbereiche", "All data areas",
            "Auch Kalender, Notizen, Fotos, Meldungen, Discord, Steam-Freunde, Fenster",
            "Also calendar, notes, photos, notifications, Discord, Steam friends, windows"),
    };

    private const int ControlIndex = 0;
    /// <summary>"Alle Datenbereiche": the last row, the only one that does not need "Bedienen".</summary>
    private static readonly int DataIndex = Items.Count - 1;

    /// <summary>The order of the written token list (RemoteDefaults.SetupTokens), which is not the order of the rows.</summary>
    private static readonly string[] TokenOrder = { "control", "launch", "haScripts", "pcActions", "pcControl", "discord", "approvals", "files", "data" };

    /// <summary>Every token the app's setup list knows, besides "view" (RemoteDefaults.SetupTokens).</summary>
    public static IEnumerable<string> AllTokens => TokenOrder;

    /// <summary>The rights page belongs to phones and tablets: usage "devices" or "both".</summary>
    public static bool Needed(string? usage) => usage is "devices" or "both";

    /// <summary>
    /// The token list for the checked rows (in the order of <see cref="Items"/>; the list is written in the token order). Every right but "data" needs "control",
    /// and "launch" carries it; without "control" only "data" can stay. Nothing left of the rights: "view" (never an empty
    /// value, which the app would take for "nothing chosen"). "view,data" is a plain view-only device that may read
    /// every data area. A list of the wrong length is not an answer: "view".
    /// </summary>
    public static string Tokens(IReadOnlyList<bool> checkedRows)
    {
        if (checkedRows.Count != Items.Count) return "view";
        var control = checkedRows[ControlIndex];
        var on = new HashSet<string>();
        for (var i = 0; i < Items.Count; i++)
            if (checkedRows[i] && (i == ControlIndex || i == DataIndex || control)) on.Add(Items[i].Token);
        var tokens = TokenOrder.Where(on.Contains).ToList();
        if (!tokens.Contains("control") && !tokens.Contains("data")) return "view";
        if (!tokens.Contains("control")) tokens.Insert(0, "view");
        return string.Join(",", tokens);
    }

    /// <summary>The answers, in the order of their tiles: "Alles erlauben", "Nur ansehen", "Selbst wählen".</summary>
    public enum Answer { Everything, ViewOnly, Own }

    /// <summary>
    /// The sentence below the tiles: what the answer includes, so nothing hides behind one word. It names what reaches
    /// further than the dashboard itself (starting programs, PC actions, AI approvals, files) and that private things are among
    /// the data areas. Empty for "Selbst wählen": there the rows say it.
    /// </summary>
    public static string Includes(Answer answer, bool english) => answer switch
    {
        Answer.Everything => english
            ? "This covers starting programs, PC actions such as shutting down, AI approvals, sending files to the PC and all data areas, including calendar, notes and photos."
            : "Dazu gehören: Programme starten, PC-Aktionen wie Herunterfahren, KI-Freigaben, Dateien an den PC senden und alle Datenbereiche, auch Kalender, Notizen und Fotos.",
        Answer.ViewOnly => english
            ? "All data areas are visible, including calendar, notes and photos."
            : "Zu sehen sind alle Datenbereiche, auch Kalender, Notizen und Fotos.",
        _ => "",
    };

    /// <summary>
    /// The answer and the rows it stands for: what the setup hands over always comes from the rows. "Alles erlauben" is
    /// preselected and has every row on, "Nur ansehen" only the data areas. "Selbst wählen" starts from the rows as they
    /// are and stays the answer whatever they say then. No row is ever locked, as in the app (switchRight).
    /// </summary>
    public sealed class State
    {
        private readonly bool[] _rows = Items.Select(i => i.Default).ToArray();
        /// <summary>The rows at the moment "Bedienen" was switched off: they come back with it.</summary>
        private bool[]? _beforeControlOff;

        public Answer Answer { get; private set; } = Answer.Everything;
        public IReadOnlyList<bool> Rows => _rows;

        public void Choose(Answer answer)
        {
            Answer = answer;
            if (answer == Answer.Own) return;
            _beforeControlOff = null;
            for (var i = 0; i < _rows.Length; i++) _rows[i] = answer == Answer.Everything || i == DataIndex;
        }

        /// <summary>One switch. Every right but the data areas needs "Bedienen": switched off it takes them along, and one
        /// of them switched on brings it with it.</summary>
        public void Switch(int row, bool on)
        {
            if (_rows[row] == on) return;
            if (row == ControlIndex)
            {
                var before = _rows.ToArray();
                for (var i = 0; i < _rows.Length; i++)
                    if (i != ControlIndex && i != DataIndex) _rows[i] = on && _beforeControlOff != null && _beforeControlOff[i];
                _beforeControlOff = on ? null : before;
            }
            else if (on && row != DataIndex)
            {
                _rows[ControlIndex] = true;
                _beforeControlOff = null;
            }
            _rows[row] = on;
        }
    }

    /// <summary>True when the text is a list of known tokens only (letters and commas, nothing else): what the registry
    /// value may hold.</summary>
    public static bool Valid(string? tokens)
    {
        if (string.IsNullOrWhiteSpace(tokens) || tokens!.Length > 120) return false;
        var known = new HashSet<string>(AllTokens, StringComparer.OrdinalIgnoreCase) { "view" };
        var parts = tokens.Split(',');
        return parts.All(p => known.Contains(p.Trim())) && parts.Any(p => p.Trim().Length > 0);
    }
}
