package fixture.calendar;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public class ReceiverActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        final TextView status = new TextView(this);
        setContentView(status);
        JSONObject result = new JSONObject();
        try {
            Intent intent = getIntent();
            Uri uri = intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
            if (!Intent.ACTION_SEND.equals(intent.getAction()) || uri == null) {
                throw new IllegalStateException("Expected ACTION_SEND stream");
            }
            result.put("action", intent.getAction()).put("scheme", uri.getScheme())
                  .put("authority", uri.getAuthority()).put("mime", intent.getType());
            try (Cursor name = getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (name == null || !name.moveToFirst()) throw new IllegalStateException("No filename returned");
                result.put("filename", name.getString(0));
            }
            try (InputStream stream = getContentResolver().openInputStream(uri); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                if (stream == null) throw new IllegalStateException("No readable stream");
                byte[] buffer = new byte[1024];
                for (int count; (count = stream.read(buffer)) != -1;) {
                    bytes.write(buffer, 0, count);
                    if (bytes.size() > 64 * 1024) throw new IllegalStateException("Unexpectedly large fixture");
                }
                result.put("bytes", Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP));
            }
            status.setText("Received a readable fixture file");
        } catch (Exception error) {
            try { result.put("error", error.getClass().getSimpleName()); } catch (Exception ignored) {}
            status.setText("Could not receive fixture file");
        }
        try (FileOutputStream file = openFileOutput("result.json", MODE_PRIVATE)) {
            file.write(result.toString().getBytes(StandardCharsets.UTF_8));
        } catch (Exception error) {
            throw new IllegalStateException("Could not record fixture result", error);
        }
    }
}
