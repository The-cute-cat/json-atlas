package io.github.thecutecat.jsonatlas;

import com.intellij.ide.ui.LafManager;
import com.intellij.ide.ui.LafManagerListener;
import com.intellij.openapi.Disposable;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.ide.CopyPasteManager;
import com.intellij.openapi.options.ShowSettingsUtil;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.util.Disposer;
import com.intellij.ui.JBColor;
import com.intellij.ui.jcef.JBCefBrowser;
import com.intellij.ui.jcef.JBCefBrowserBase;
import com.intellij.ui.jcef.JBCefJSQuery;
import org.cef.browser.CefBrowser;
import org.cef.browser.CefFrame;
import org.cef.handler.CefLifeSpanHandlerAdapter;
import org.cef.handler.CefRequestHandlerAdapter;
import org.cef.network.CefRequest;

import javax.swing.JComponent;
import java.awt.datatransfer.StringSelection;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Base64;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;

final class PreviewBrowser implements Disposable {
    private static final String PAGE = "file:///json-atlas-preview.html";
    private static final int MAX_BYTES = 32 * 1024 * 1024;
    private static final int CHUNK_BYTES = 192 * 1024;
    private final JBCefBrowser browser;
    private final AtomicBoolean reading = new AtomicBoolean();
    private volatile boolean closed;

    PreviewBrowser(Project project, Path path) throws IOException {
        String html = resource("/preview.html");
        String bridge = resource("/intellij-preview.js");
        browser = new JBCefBrowser();
        Disposer.register(this, browser);
        try {
            JBCefBrowserBase queryBrowser = browser;
            var ready = JBCefJSQuery.create(queryBrowser);
            var copy = JBCefJSQuery.create(queryBrowser);
            var settings = JBCefJSQuery.create(queryBrowser);
            Disposer.register(browser, ready);
            Disposer.register(browser, copy);
            Disposer.register(browser, settings);
            ready.addHandler(ignored -> {
                if (reading.compareAndSet(false, true)) {
                    sendTheme(LafManager.getInstance());
                    ApplicationManager.getApplication().executeOnPooledThread(() -> sendFile(path));
                }
                return new JBCefJSQuery.Response("ok");
            });
            copy.addHandler(PreviewBrowser::copyText);
            var app = ApplicationManager.getApplication();
            var connection = app.getMessageBus().connect(this);
            connection.subscribe(AtlasSettings.CHANGED, () -> {
                if (reading.get()) sendSettings();
            });
            connection.subscribe(LafManagerListener.TOPIC, manager -> {
                if (reading.get()) sendTheme(manager);
            });
            settings.addHandler(ignored -> {
                app.invokeLater(() -> {
                    if (!closed && !project.isDisposed()) {
                        ShowSettingsUtil.getInstance().showSettingsDialog(project, AtlasSettings.class);
                    }
                });
                return new JBCefJSQuery.Response("ok");
            });
            restrictNavigation();
            String nonce = UUID.randomUUID().toString();
            String policy = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; "
                + "script-src 'nonce-" + nonce + "'; worker-src data:; img-src data:; style-src 'unsafe-inline';\">";
            String initialTheme = theme(LafManager.getInstance());
            bridge = bridge.replace("__HOST_THEME__", initialTheme)
                .replace("__READY_QUERY__", ready.inject("'ready'"))
                .replace("__COPY_QUERY__", copy.inject("event.text", "copied", "failed"))
                .replace("__SETTINGS_QUERY__", settings.inject("'openSettings'"));
            String script = "<script nonce=\"" + nonce + "\">" + bridge + "</script>";
            String locale = "<meta name=\"json-atlas-host-language\" content=\"" + AtlasLanguage.tag() + "\">";
            String loading = AtlasLanguage.text("Reading file…", "正在读取文件…");
            browser.loadHTML(html.replace("<html ", "<html data-preview-host=\"intellij\" data-theme=\"" + initialTheme + "\" ")
                .replace("<head>", "<head>" + policy + locale + script)
                .replace("<p id=\"extensionPreviewStatus\" role=\"status\" hidden></p>",
                    "<p id=\"extensionPreviewStatus\" role=\"status\">" + loading + "</p>")
                .replace("<script type=\"module\">", "<script type=\"module\" nonce=\"" + nonce + "\">"), PAGE);
        } catch (RuntimeException error) {
            Disposer.dispose(this);
            throw error;
        }
    }

    private void restrictNavigation() {
        var client = browser.getJBCefClient();
        var cef = browser.getCefBrowser();
        client.addRequestHandler(new CefRequestHandlerAdapter() {
            @Override
            public boolean onBeforeBrowse(CefBrowser source, CefFrame frame, CefRequest request, boolean gesture, boolean redirect) {
                String url = request.getURL();
                return !PAGE.equals(url) && !"about:blank".equals(url);
            }
        }, cef);
        client.addLifeSpanHandler(new CefLifeSpanHandlerAdapter() {
            @Override
            public boolean onBeforePopup(CefBrowser source, CefFrame frame, String targetUrl, String targetFrameName) {
                return true;
            }
        }, cef);
    }

    private static String resource(String name) throws IOException {
        try (var input = Objects.requireNonNull(PreviewBrowser.class.getResourceAsStream(name), name)) {
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private static JBCefJSQuery.Response copyText(String text) {
        var app = ApplicationManager.getApplication();
        Runnable write = () -> CopyPasteManager.getInstance().setContents(new StringSelection(text));
        try {
            if (app.isDispatchThread()) write.run();
            else app.invokeAndWait(write);
            return new JBCefJSQuery.Response("ok");
        } catch (RuntimeException error) {
            return new JBCefJSQuery.Response(null, 1, "Clipboard unavailable");
        }
    }

    private void sendFile(Path path) {
        try {
            if (closed) return;
            sendSettings();
            if (!Files.isRegularFile(path)) {
                sendError(AtlasLanguage.text("Could not read this local file.", "无法读取此本地文件。"));
                return;
            }
            if (Files.size(path) > MAX_BYTES) {
                sendSizeLimitError();
                return;
            }
            byte[] bytes;
            try (var input = Files.newInputStream(path)) {
                bytes = input.readNBytes(MAX_BYTES + 1);
            }
            if (bytes.length > MAX_BYTES) {
                sendSizeLimitError();
                return;
            }
            var encoder = Base64.getEncoder();
            String name = encoder.encodeToString(path.getFileName().toString().getBytes(StandardCharsets.UTF_8));
            execute("window.jsonAtlasReceive.begin('" + name + "'," + bytes.length + ")");
            for (int offset = 0; offset < bytes.length && !closed; offset += CHUNK_BYTES) {
                byte[] chunk = Arrays.copyOfRange(bytes, offset, Math.min(offset + CHUNK_BYTES, bytes.length));
                execute("window.jsonAtlasReceive.append('" + encoder.encodeToString(chunk) + "')");
            }
            execute("window.jsonAtlasReceive.end()");
        } catch (IOException | RuntimeException error) {
            sendError(AtlasLanguage.text("Could not read this local file.", "无法读取此本地文件。"));
        }
    }

    private void sendSizeLimitError() {
        sendError(AtlasLanguage.text(
            "This preview supports files up to 32 MiB. Open larger files in the JSON Atlas desktop app, which supports disk indexing.",
            "此预览支持最大 32 MiB 的文件。较大的文件可用支持磁盘索引的 JSON Atlas 桌面版打开。"));
    }

    private void sendSettings() {
        String encoded = Base64.getEncoder().encodeToString(AtlasSettings.stored().getBytes(StandardCharsets.UTF_8));
        execute("window.jsonAtlasReceive.settings('" + encoded + "')");
    }

    private static String theme(LafManager manager) {
        var current = manager.getCurrentUIThemeLookAndFeel();
        boolean dark = current != null ? current.isDark() : !JBColor.isBright();
        return dark ? "dark" : "light";
    }

    private void sendTheme(LafManager manager) {
        execute("window.jsonAtlasReceive.theme('" + theme(manager) + "')");
    }

    private void sendError(String text) {
        execute("window.jsonAtlasReceive.error(" + new com.google.gson.JsonPrimitive(text) + ")");
    }

    private void execute(String script) {
        if (!closed) browser.getCefBrowser().executeJavaScript(script, PAGE, 0);
    }

    JComponent component() {
        return browser.getComponent();
    }

    @Override
    public void dispose() {
        closed = true;
    }
}
