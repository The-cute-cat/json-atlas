package io.github.thecutecat.jsonatlas;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.google.gson.JsonPrimitive;
import com.intellij.ide.projectView.ProjectView;
import com.intellij.ide.util.PropertiesComponent;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.fileEditor.ex.FileEditorManagerEx;
import com.intellij.openapi.options.SearchableConfigurable;
import com.intellij.openapi.project.ProjectManager;
import com.intellij.ui.IconDeferrer;
import com.intellij.ui.components.JBCheckBox;
import com.intellij.ui.components.JBScrollPane;
import com.intellij.ui.table.JBTable;
import com.intellij.util.messages.Topic;
import com.intellij.util.ui.FormBuilder;
import org.jetbrains.annotations.NotNull;

import javax.swing.*;
import javax.swing.table.DefaultTableModel;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class AtlasSettings implements SearchableConfigurable {
    // Retain the key written by earlier plugin versions.
    private static final String KEY = "json.atlas.preview.settings";
    private static final String FILE_ICONS_KEY = "json.atlas.file.icons";
    public interface Listener { void changed(); }
    static final Topic<Listener> CHANGED = Topic.create("JSON Atlas Local preview settings changed", Listener.class);
    private static final List<String> MENU_IDS = List.of("ctxCopyPath", "ctxExpandSubtree", "ctxCollapse",
        "ctxHideNode", "ctxViewFull", "ctxCopy");
    private static final List<String> MENU_LABELS = List.of(AtlasLanguage.text("Copy path", "复制路径"), AtlasLanguage.text("Expand descendants", "展开子树"), AtlasLanguage.text("Collapse descendants", "收起子树"),
        AtlasLanguage.text("Temporarily hide", "临时隐藏"), AtlasLanguage.text("View full value", "查看完整值"), AtlasLanguage.text("Copy value", "复制值"));
    private final Map<String, JComponent> fields = new LinkedHashMap<>();
    private JBTable table;
    private JPanel panel;
    private JBCheckBox fileIcons;

    static String stored() {
        return PropertiesComponent.getInstance().getValue(KEY, "{}");
    }

    static boolean useAtlasFileIcons() {
        return PropertiesComponent.getInstance().getBoolean(FILE_ICONS_KEY);
    }

    @Override public @NotNull String getId() { return "json.atlas.settings"; }
    @Override public @NotNull String getDisplayName() { return "JSON Atlas Local"; }

    @Override
    public JComponent createComponent() {
        var form = FormBuilder.createFormBuilder();
        fileIcons = new JBCheckBox(AtlasLanguage.text(
            "Use JSON Atlas Local file icons", "使用 JSON Atlas Local 文件图标"));
        form.addComponent(fileIcons);
        choices(form, "theme", AtlasLanguage.text("Preview theme:", "预览主题"), new Choice("system", AtlasLanguage.text("Follow IDE", "跟随 IDE")), new Choice("light", AtlasLanguage.text("Light", "浅色")), new Choice("dark", AtlasLanguage.text("Dark", "深色")));
        checkbox(form, "legacyTreeLayout", AtlasLanguage.text("Use horizontal tree layout", "使用横向树形布局"));
        choices(form, "defaultLevels", AtlasLanguage.text("Default expansion levels:", "默认展开层数"), 0, 1, 2, 3);
        choices(form, "branchLineAction", AtlasLanguage.text("Double-click a branch line:", "双击分支竖线"), new Choice("jump", AtlasLanguage.text("Jump to parent", "跳到父节点")),
            new Choice("collapse", AtlasLanguage.text("Jump and collapse", "跳转并收起分支")), new Choice("off", AtlasLanguage.text("Do nothing", "无操作")));
        checkbox(form, "nodeSelectionStyle", AtlasLanguage.text("Outline the selected node", "描边标记选中的节点"));
        choices(form, "indexBase", AtlasLanguage.text("First displayed array index:", "数组下标起始值"), 0, 1);
        checkbox(form, "underlineArrayIndexes", AtlasLanguage.text("Underline array indexes", "为数组下标添加下划线"));
        checkbox(form, "ignoreArrayIndexesOnHide", AtlasLanguage.text("Ignore indexes when temporarily hiding nodes", "临时隐藏节点时忽略数组下标"));
        checkbox(form, "limitValueHeight", AtlasLanguage.text("Limit the displayed height of long values", "限制长值的显示高度"));
        choices(form, "valueMaxLines", AtlasLanguage.text("Maximum displayed value lines:", "值的最大显示行数"), 6, 3, 10, 20);
        checkbox(form, "jsonlWrapArray", AtlasLanguage.text("Show JSON Lines records as an array", "将 JSON Lines 记录显示为数组"));
        checkbox(form, "strictJsonl", AtlasLanguage.text("Reject JSON Lines containing invalid records or comments", "拒绝包含无效记录或注释的 JSON Lines"));
        checkbox(form, "vimEditing", AtlasLanguage.text("Enable Vim-style shortcuts", "启用 Vim 风格快捷键"));
        table = new JBTable(new DefaultTableModel(new String[]{AtlasLanguage.text("Node menu item", "节点菜单项"), AtlasLanguage.text("Show", "显示")}, 0) {
            @Override public Class<?> getColumnClass(int column) { return column == 1 ? Boolean.class : String.class; }
            @Override public boolean isCellEditable(int row, int column) { return column == 1; }
        });
        table.setSelectionMode(ListSelectionModel.SINGLE_SELECTION);
        table.setPreferredScrollableViewportSize(new java.awt.Dimension(300, 110));
        var buttons = new JPanel();
        for (int delta : new int[]{-1, 1}) {
            var move = new JButton(delta < 0 ? AtlasLanguage.text("Move Up", "上移") : AtlasLanguage.text("Move Down", "下移"));
            move.addActionListener(event -> moveRow(delta));
            buttons.add(move);
        }
        form.addLabeledComponent(AtlasLanguage.text("Node menu:", "节点菜单"), new JBScrollPane(table)).addComponent(buttons);
        panel = form.addComponentFillVertically(new JPanel(), 0).getPanel();
        return panel;
    }

    private record Choice(String key, String label) {
        @Override public String toString() { return label; }
    }

    private void choices(FormBuilder form, String key, String label, Object... options) {
        var combo = new JComboBox<>(options);
        fields.put(key, combo);
        form.addLabeledComponent(label, combo);
    }

    private void checkbox(FormBuilder form, String key, String label) {
        var box = new JBCheckBox(label);
        fields.put(key, box);
        form.addComponent(box);
    }

    private DefaultTableModel model() { return (DefaultTableModel) table.getModel(); }

    private void moveRow(int delta) {
        int row = table.getSelectedRow(), next = row + delta;
        if (row >= 0 && next >= 0 && next < table.getRowCount()) {
            model().moveRow(row, row, next);
            table.setRowSelectionInterval(next, next);
        }
    }

    private static JsonObject read() {
        try {
            var value = JsonParser.parseString(stored());
            if (value.isJsonObject()) return value.getAsJsonObject();
        } catch (RuntimeException ignored) {}
        return new JsonObject();
    }

    @Override
    public void reset() {
        fileIcons.setSelected(useAtlasFileIcons());
        var saved = read();
        fields.forEach((key, field) -> {
            var value = saved.get(key);
            if (field instanceof JCheckBox box) {
                box.setSelected(value instanceof JsonPrimitive p && p.isBoolean()
                    ? p.getAsBoolean() : key.equals("jsonlWrapArray"));
            } else if (field instanceof JComboBox<?> combo) {
                combo.setSelectedIndex(0);
                for (int i = 0; i < combo.getItemCount(); i++) {
                    if (primitive(combo.getItemAt(i)).equals(value)) combo.setSelectedIndex(i);
                }
            }
        });
        model().setRowCount(0);
        var remaining = new java.util.LinkedHashSet<>(MENU_IDS);
        if (saved.get("contextMenu") instanceof JsonArray menu) {
            for (var item : menu) {
                if (!(item instanceof JsonObject row) || !(row.get("id") instanceof JsonPrimitive id)
                    || !(row.get("enabled") instanceof JsonPrimitive enabled) || !enabled.isBoolean()) continue;
                String key = id.getAsString();
                if (remaining.remove(key)) model().addRow(new Object[]{MENU_LABELS.get(MENU_IDS.indexOf(key)), enabled.getAsBoolean()});
            }
        }
        for (String key : remaining) {
            int index = MENU_IDS.indexOf(key);
            model().addRow(new Object[]{MENU_LABELS.get(index), index < 4});
        }
        baseline = values();
    }

    private static JsonPrimitive primitive(Object value) {
        return value instanceof Number number ? new JsonPrimitive(number)
            : new JsonPrimitive(((Choice) value).key());
    }

    private JsonObject baseline;

    private JsonObject values() {
        var data = new JsonObject();
        fields.forEach((key, field) -> {
            if (field instanceof JCheckBox box) data.addProperty(key, box.isSelected());
            else if (field instanceof JComboBox<?> combo) data.add(key, primitive(combo.getSelectedItem()));
        });
        var menu = new JsonArray();
        for (int row = 0; row < table.getRowCount(); row++) {
            var item = new JsonObject();
            item.addProperty("id", MENU_IDS.get(MENU_LABELS.indexOf(model().getValueAt(row, 0))));
            item.addProperty("enabled", Boolean.TRUE.equals(model().getValueAt(row, 1)));
            menu.add(item);
        }
        data.add("contextMenu", menu);
        return data;
    }

    @Override public boolean isModified() {
        return panel != null && (fileIcons.isSelected() != useAtlasFileIcons() || !values().equals(baseline));
    }

    @Override
    public void apply() {
        if (table.isEditing()) table.getCellEditor().stopCellEditing();
        baseline = values();
        PropertiesComponent.getInstance().setValue(KEY, baseline.toString());
        if (fileIcons.isSelected() != useAtlasFileIcons()) {
            PropertiesComponent.getInstance().setValue(FILE_ICONS_KEY, fileIcons.isSelected(), false);
            IconDeferrer.getInstance().clearCache();
            for (var project : ProjectManager.getInstance().getOpenProjects()) {
                ProjectView.getInstance(project).refresh();
                FileEditorManagerEx.getInstanceEx(project).refreshIcons();
            }
        }
        ApplicationManager.getApplication().getMessageBus().syncPublisher(CHANGED).changed();
    }

    @Override
    public void disposeUIResources() {
        fields.clear();
        table = null;
        panel = null;
        fileIcons = null;
    }
}
