package io.github.morty8170.emberdeck;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** The message inside a request (contract-notify.md section 5). */
final class NotifyMessageTest {
    private static final String ID = "9WqKC36bSoQhk7GvDfijqQ";
    private static final String OTHER = "A3yqHylmaGFaUtmwQpKODw";

    void testWritesTheSharedMessages() throws Exception {
        Map<String, Object> vectors = Expect.fixture("notify-vectors.json");
        List<Object> requests = Expect.list(vectors.get("requests"));
        Notice chat = new Notice(ID, "Chat", "message", "Familie", "Essen um sieben? Gr\u00FC\u00DFe \uD83D\uDC4B", 1_000_000, false);
        Notice mail = new Notice(OTHER, "Mail", "mail", null, null, 104_000, true);
        Expect.equal(Json.object(Expect.text(Expect.map(requests.get(0)), "plain")), Json.object(NotifyMessage.HELLO), "hello");
        Expect.equal(Json.object(Expect.text(Expect.map(requests.get(1)), "plain")), Json.object(NotifyMessage.whole(List.of(chat, mail), 1_004_000)), "full");
        Notice changed = new Notice(ID, "Chat", "message", "Familie", "Sagte \"halb acht\" \\o/", 5000, false);
        Expect.equal(Json.object(Expect.text(Expect.map(requests.get(2)), "plain")), Json.object(NotifyMessage.change(List.of(changed), List.of(OTHER), 5000)), "change");
        Expect.equal(Json.object(Expect.text(Expect.map(requests.get(3)), "plain")), Json.object(NotifyMessage.FAREWELL), "farewell");
    }

    void testAgeStaysInItsBoundsAndOldOnesAreQuiet() {
        Notice future = new Notice(ID, "Chat", "message", "a", "b", 9_000, false);
        Expect.that(NotifyMessage.whole(List.of(future), 1_000).contains("\"age\":0"), "a clock that was set back");
        Notice old = new Notice(ID, "Chat", "message", "a", "b", 0, false);
        String text = NotifyMessage.whole(List.of(old), 121_000);
        Expect.that(text.contains("\"age\":121") && text.contains("\"quiet\":true"), "older than two minutes: no banner");
        Expect.that(!NotifyMessage.whole(List.of(old), 120_000).contains("quiet"), "two minutes: still one");
    }

    void testTheLargestWholeListFits() {
        List<Notice> list = new ArrayList<>();
        for (int i = 0; i < 32; i++) {
            list.add(new Notice(ID, Expect.times("\u20AC", 40), "message", Expect.times("\u20AC", 80), Expect.times("\u20AC", 300), 0, true));
        }
        int bytes = NotifyMessage.whole(list, 86_400_000).getBytes(StandardCharsets.UTF_8).length;
        Expect.that(bytes <= 48_000, bytes + " bytes");
        list.clear();
        for (int i = 0; i < 32; i++) {
            list.add(new Notice(ID, Expect.times("\"", 40), "message", Expect.times("\\", 80), Expect.times("\"", 300), 0, true));
        }
        Expect.that(NotifyMessage.whole(list, 0).getBytes(StandardCharsets.UTF_8).length <= 48_000, "quotes and backslashes");
    }

    void testLimitsAreTheSharedOnes() throws Exception {
        Map<String, Object> limits = Expect.map(Expect.fixture("notify-vectors.json").get("limits"));
        Expect.equal(Expect.number(limits, "notices"), (long) NotifyMessage.NOTICES, "notices");
        Expect.equal(Expect.number(limits, "gone"), (long) NotifyMessage.GONE, "gone");
        Expect.equal(Expect.number(limits, "app"), (long) NoticeText.APP, "app");
        Expect.equal(Expect.number(limits, "title"), (long) NoticeText.TITLE, "title");
        Expect.equal(Expect.number(limits, "text"), (long) NoticeText.TEXT, "text");
        Expect.equal(Expect.number(limits, "ageSeconds"), (long) NotifyMessage.AGE_SECONDS, "age");
    }
}
