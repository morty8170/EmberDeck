package io.github.morty8170.emberdeck;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * The app's word to its notification listener, in the listener's process (NoticeShare.poke): look again. Not exported,
 * reads nothing of the intent.
 */
public final class NoticePoke extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        NoticeListener.lookAgain(context);
    }
}
