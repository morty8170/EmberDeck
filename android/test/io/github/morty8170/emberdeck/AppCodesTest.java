package io.github.morty8170.emberdeck;

import java.util.List;

/** AppCodes: at most the last five codes, oldest first, each with its time. */
final class AppCodesTest {
    void testKeepsOnlyTheLastFive() {
        AppCodes.clear();
        for (int i = 1; i <= 7; i++) {
            AppCodes.note(i % 2 == 0 ? AppCodes.RENDERER : AppCodes.UNREACHABLE, i);
        }
        List<AppCodes.Entry> recent = AppCodes.recent();
        if (recent.size() != 5) {
            throw new AssertionError("expected 5 codes, got " + recent.size());
        }
        if (recent.get(0).at() != 3 || recent.get(4).at() != 7 || !AppCodes.UNREACHABLE.equals(recent.get(4).code())) {
            throw new AssertionError("unexpected order: " + recent);
        }
        AppCodes.clear();
    }
}
