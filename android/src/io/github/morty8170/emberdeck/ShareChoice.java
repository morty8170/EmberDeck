package io.github.morty8170.emberdeck;

import java.util.List;

/**
 * What the person chose on the phone: the apps whose notifications the PC may show (nothing at first), whether title and
 * text go along ({@code texts}; without it only the app's name goes, for every notification) and whether silent ones go
 * too. Only the app's own screen changes it, never a page.
 */
record ShareChoice(List<String> apps, boolean texts, boolean silent) {
    static final ShareChoice NOTHING = new ShareChoice(List.of(), false, false);

    ShareChoice {
        apps = List.copyOf(apps);
    }

    @Override
    public String toString() {
        return "choice of " + apps.size();
    }
}
