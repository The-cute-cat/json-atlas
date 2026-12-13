package io.github.thecutecat.jsonatlas;

import com.intellij.openapi.diagnostic.Logger;
import com.intellij.openapi.fileEditor.FileEditor;
import com.intellij.openapi.fileEditor.FileEditorManager;
import com.intellij.openapi.fileEditor.FileEditorPolicy;
import com.intellij.openapi.fileEditor.FileEditorProvider;
import com.intellij.openapi.fileEditor.FileEditorState;
import com.intellij.openapi.fileTypes.PlainTextFileType;
import com.intellij.openapi.project.DumbAware;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.util.Disposer;
import com.intellij.openapi.util.Key;
import com.intellij.openapi.util.UserDataHolderBase;
import com.intellij.openapi.vfs.VirtualFile;
import com.intellij.testFramework.LightVirtualFile;
import com.intellij.ui.components.JBLabel;
import com.intellij.ui.jcef.JBCefApp;
import org.jetbrains.annotations.NotNull;

import javax.swing.JComponent;
import javax.swing.SwingConstants;
import java.beans.PropertyChangeListener;

public final class AtlasEditorProvider implements FileEditorProvider, DumbAware {
    private static final Logger LOG = Logger.getInstance(AtlasEditorProvider.class);
    private static final Key<VirtualFile> PREVIEW_SOURCE = Key.create("json.atlas.preview.source");

    static void open(Project project, VirtualFile source) {
        var manager = FileEditorManager.getInstance(project);
        for (var file : manager.getOpenFiles()) {
            if (source.equals(file.getUserData(PREVIEW_SOURCE))) {
                manager.openFile(file, true);
                return;
            }
        }
        // The IDE keeps closed preview files in its tab history, including during plugin unload.
        var preview = new LightVirtualFile(source.getName() + " [JSON Atlas Local]", PlainTextFileType.INSTANCE, "");
        preview.putUserData(PREVIEW_SOURCE, source);
        preview.setWritable(false);
        manager.openFile(preview, true);
    }

    static VirtualFile previewSource(VirtualFile file) {
        return file == null ? null : file.getUserData(PREVIEW_SOURCE);
    }

    @Override
    public boolean accept(@NotNull Project project, @NotNull VirtualFile file) {
        return previewSource(file) != null;
    }

    @Override
    public @NotNull FileEditor createEditor(@NotNull Project project, @NotNull VirtualFile file) {
        return new AtlasEditor(project, file, previewSource(file));
    }

    @Override
    public @NotNull String getEditorTypeId() {
        return "json-atlas-preview";
    }

    @Override
    public @NotNull FileEditorPolicy getPolicy() {
        return FileEditorPolicy.HIDE_DEFAULT_EDITOR;
    }

    private static final class AtlasEditor extends UserDataHolderBase implements FileEditor {
        private final VirtualFile file;
        private final JComponent component;

        private AtlasEditor(Project project, VirtualFile file, VirtualFile source) {
            this.file = file;
            this.component = createComponent(project, source);
        }

        private JComponent createComponent(Project project, VirtualFile source) {
            if (!JBCefApp.isSupported()) {
                return new JBLabel(AtlasLanguage.text("The IDE's embedded browser (JCEF) is unavailable.", "IDE 的内嵌浏览器（JCEF）不可用。"), SwingConstants.CENTER);
            }
            try {
                var preview = new PreviewBrowser(project, source.toNioPath());
                Disposer.register(this, preview);
                return preview.component();
            } catch (Exception error) {
                LOG.warn("Could not open JSON Atlas Local preview", error);
                return new JBLabel(AtlasLanguage.text("Could not open this file in JSON Atlas Local.", "无法在 JSON Atlas Local 中打开此文件。"), SwingConstants.CENTER);
            }
        }

        @Override public @NotNull JComponent getComponent() { return component; }
        @Override public JComponent getPreferredFocusedComponent() { return component; }
        @Override public @NotNull String getName() { return "JSON Atlas Local"; }
        @Override public @NotNull VirtualFile getFile() { return file; }
        @Override public boolean isModified() { return false; }
        @Override public boolean isValid() { return file.isValid(); }
        @Override public void setState(@NotNull FileEditorState state) {}
        @Override public void addPropertyChangeListener(@NotNull PropertyChangeListener listener) {}
        @Override public void removePropertyChangeListener(@NotNull PropertyChangeListener listener) {}
        @Override public void dispose() {}
    }
}
