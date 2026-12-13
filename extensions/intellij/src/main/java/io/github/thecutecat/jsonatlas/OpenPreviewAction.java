package io.github.thecutecat.jsonatlas;

import com.intellij.openapi.actionSystem.ActionUpdateThread;
import com.intellij.openapi.actionSystem.AnActionEvent;
import com.intellij.openapi.actionSystem.CommonDataKeys;
import com.intellij.openapi.project.DumbAwareAction;
import com.intellij.openapi.vfs.VirtualFile;
import org.jetbrains.annotations.NotNull;

import java.util.Locale;
import java.util.Set;

public final class OpenPreviewAction extends DumbAwareAction {
    private static final Set<String> EXTENSIONS = Set.of("json", "jsonl", "ndjson", "jsonlines");

    private static boolean canPreview(VirtualFile file) {
        return file != null && file.isValid() && !file.isDirectory() && file.isInLocalFileSystem()
            && file.getExtension() != null && EXTENSIONS.contains(file.getExtension().toLowerCase(Locale.ROOT));
    }

    @Override
    public @NotNull ActionUpdateThread getActionUpdateThread() {
        return ActionUpdateThread.BGT;
    }

    @Override
    public void update(@NotNull AnActionEvent event) {
        event.getPresentation().setText(AtlasLanguage.text("Open in JSON Atlas Local", "用 JSON Atlas Local 打开"));
        event.getPresentation().setDescription(AtlasLanguage.text("Open a JSON tree preview", "打开 JSON 树形预览"));
        event.getPresentation().setEnabledAndVisible(event.getProject() != null && canPreview(event.getData(CommonDataKeys.VIRTUAL_FILE)));
    }

    @Override
    public void actionPerformed(@NotNull AnActionEvent event) {
        var project = event.getProject();
        var file = event.getData(CommonDataKeys.VIRTUAL_FILE);
        if (project != null && canPreview(file)) AtlasEditorProvider.open(project, file);
    }
}
