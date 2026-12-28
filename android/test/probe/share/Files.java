package io.github.morty8170.shareprobe;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.OutputStream;

/**
 * Test only: makes files up. content://…/NAME?size=N[&amp;says=M][&amp;type=T]: N bytes of the pattern the tests know, a stated
 * size of M (or none with says=none), "gone" as a name cannot be opened.
 */
public final class Files extends ContentProvider {
    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
        MatrixCursor c = new MatrixCursor(new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
        String says = uri.getQueryParameter("says");
        String size = says == null ? uri.getQueryParameter("size") : says;
        c.addRow(new Object[] {uri.getLastPathSegment(), "none".equals(size) ? null : Long.valueOf(size)});
        return c;
    }

    @Override
    public String getType(Uri uri) {
        String type = uri.getQueryParameter("type");
        return type == null ? "image/jpeg" : type;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if ("gone".equals(uri.getLastPathSegment())) {
            throw new FileNotFoundException("gone");
        }
        long size = Long.parseLong(uri.getQueryParameter("size"));
        try {
            ParcelFileDescriptor[] pipe = ParcelFileDescriptor.createPipe();
            new Thread(() -> {
                try (OutputStream out = new ParcelFileDescriptor.AutoCloseOutputStream(pipe[1])) {
                    byte[] buffer = new byte[65536];
                    for (long at = 0; at < size; ) {
                        int n = (int) Math.min(buffer.length, size - at);
                        for (int i = 0; i < n; i++) {
                            long p = at + i;
                            buffer[i] = (byte) (p + p / 251 + 3);
                        }
                        out.write(buffer, 0, n);
                        at += n;
                    }
                } catch (IOException e) {
                    // the reader stopped
                }
            }).start();
            return pipe[0];
        } catch (IOException e) {
            throw new FileNotFoundException(e.getMessage());
        }
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] args) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] args) {
        return 0;
    }
}
