package io.github.thecutecat.jsonatlas;

import com.intellij.ide.FileIconProvider;
import com.intellij.ide.projectView.PresentationData;
import com.intellij.ide.projectView.ProjectViewNode;
import com.intellij.ide.projectView.ProjectViewNodeDecorator;
import com.intellij.openapi.project.DumbAware;
import com.intellij.openapi.project.Project;
import com.intellij.openapi.util.IconLoader;
import com.intellij.openapi.vfs.VirtualFile;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

import javax.swing.Icon;
import java.util.Locale;

public final class AtlasFileIcons implements FileIconProvider, ProjectViewNodeDecorator, DumbAware {
    @Override
    public @Nullable Icon getIcon(@NotNull VirtualFile file, int flags, @Nullable Project project) {
        return iconFor(file);
    }

    @Override
    public void decorate(@NotNull ProjectViewNode<?> node, @NotNull PresentationData data) {
        var icon = iconFor(node.getVirtualFile());
        if (icon != null) data.setIcon(icon);
    }

    private static @Nullable Icon iconFor(@Nullable VirtualFile file) {
        if (!AtlasSettings.useAtlasFileIcons()) return null;
        var source = AtlasEditorProvider.previewSource(file);
        if (source == null) source = file;
        if (!OpenPreviewAction.canPreview(source)) return null;
        String extension = source.getExtension().toLowerCase(Locale.ROOT);
        String suffix = extension.equals("json") ? "" : "-" + extension;
        return IconLoader.getIcon("/atlas-file-icon" + suffix + ".svg", AtlasFileIcons.class);
    }
}
