package app.daycast.mobile;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private WebView view;
    private final String[] tabs = {"home", "build", "run", "saved", "more"};
    private final String[] labels = {"Home", "Build", "Run", "Saved", "More"};

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#0B463D"));

        view = new WebView(this);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true);
        CookieManager.getInstance().setAcceptCookie(true);
        view.addJavascriptInterface(new Bridge(), "DaycastAndroid");
        view.setWebViewClient(new WebViewClient());
        view.loadUrl("file:///android_asset/www/index.html");

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setBackgroundColor(Color.parseColor("#0B463D"));
        bar.setGravity(Gravity.CENTER);
        for (int i = 0; i < tabs.length; i++) {
            final String tab = tabs[i];
            Button button = new Button(this);
            button.setText(labels[i]);
            button.setAllCaps(false);
            button.setTextColor(Color.parseColor("#F4EFE4"));
            button.setBackgroundColor(Color.parseColor("#0B463D"));
            button.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    view.evaluateJavascript("window.daycastGo && window.daycastGo('" + tab + "')", null);
                }
            });
            bar.addView(button, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        }

        root.addView(view, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        root.addView(bar, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        setContentView(root);
    }

    @Override
    public void onBackPressed() {
        if (view.canGoBack()) view.goBack();
        else super.onBackPressed();
    }

    public class Bridge {
        @JavascriptInterface
        public void share(String text) {
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("text/plain");
            intent.putExtra(Intent.EXTRA_TEXT, text);
            startActivity(Intent.createChooser(intent, "Share Daycast"));
        }

        @JavascriptInterface
        public String request(String method, String url, String body, String cookie) {
            HttpURLConnection conn = null;
            try {
                if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) {
                    return "{\"error\":\"Backend URL must start with http or https.\"}";
                }
                conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setRequestMethod(method);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setRequestProperty("Accept", "application/json");
                if (cookie != null && cookie.length() > 0) conn.setRequestProperty("Cookie", cookie);
                if (body != null && body.length() > 0 && !"GET".equals(method)) {
                    conn.setDoOutput(true);
                    conn.setRequestProperty("Content-Type", "application/json");
                    OutputStream out = conn.getOutputStream();
                    out.write(body.getBytes(StandardCharsets.UTF_8));
                    out.close();
                }
                int status = conn.getResponseCode();
                InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
                String text = read(stream);
                String setCookie = conn.getHeaderField("Set-Cookie");
                String safe = text.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n");
                String cookieOut = setCookie == null ? "" : setCookie.replace("\\", "\\\\").replace("\"", "\\\"");
                return "{\"status\":" + status + ",\"cookie\":\"" + cookieOut + "\",\"body\":\"" + safe + "\"}";
            } catch (Exception error) {
                String message = error.getMessage() == null ? "Request failed" : error.getMessage().replace("\"", "'");
                return "{\"error\":\"" + message + "\"}";
            } finally {
                if (conn != null) conn.disconnect();
            }
        }

        private String read(InputStream stream) throws Exception {
            if (stream == null) return "";
            BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8));
            StringBuilder out = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) out.append(line);
            reader.close();
            return out.toString();
        }
    }
}
