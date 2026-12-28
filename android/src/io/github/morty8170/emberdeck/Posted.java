package io.github.morty8170.emberdeck;

/**
 * A notification as Android's list has it, in plain values (NoticeListener fills them in), so the rule about what may
 * leave the phone needs no Android class and is tested on the PC. Never sent, stored or logged.
 */
final class Posted {
    /** NotificationManager.IMPORTANCE_DEFAULT and IMPORTANCE_UNSPECIFIED. Below default the phone itself stays silent. */
    static final int IMPORTANCE_DEFAULT = 3;
    static final int IMPORTANCE_UNKNOWN = -1000;

    String key;
    String pack;
    String app;
    String title;
    String text;
    /** Only looked at for codes and passwords, never sent. */
    String longText;
    String category;
    long postedAt;
    int importance = IMPORTANCE_UNKNOWN;
    /** Of this user: not the work profile, a private space or somebody else. False until the listener says so. */
    boolean ownUser;
    boolean own;
    boolean secret;
    boolean ongoing;
    boolean service;
    boolean media;
    boolean progress;
    boolean localOnly;
    boolean groupSummary;
    /** Android replaced the text because it is sensitive (15 and newer). */
    boolean hidden;
    /** It was there before the listener connected. */
    boolean before;
    /** An update for which the phone makes no sound again, or the phone is in "do not disturb". */
    boolean quietUpdate;
}
