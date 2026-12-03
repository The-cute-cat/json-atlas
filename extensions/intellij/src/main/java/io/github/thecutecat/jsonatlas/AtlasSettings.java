package io.github.thecutecat.jsonatlas;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.google.gson.JsonPrimitive;
import com.intellij.ide.util.PropertiesComponent;
import com.intellij.openapi.application.ApplicationManager;
import com.intellij.openapi.options.SearchableConfigurable;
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
    public interface Listener { void changed(); }
    static final Topic<Listener> CHANGED = Topic.create("JSON Atlas preview settings changed", Listener.class);
    private static final List<String> MENU_IDS = List.of("ctxCopyPath", "ctxExpandSubtree", "ctxCollapse",
        "ctxHideNode", "ctxViewFull", "ctxCopy");
    private static final List<String> MENU_LABELS = List.of("Copy path", "Expand descendants", "Collapse descendants",
        "Temporarily hide", "View full value", "Copy value");
    private final Map<String, JComponent> fields = new LinkedHashMap<>();
    private JBTable table;
    private JPanel panel;

    static String stored() {
        return PropertiesComponent.getInstance().getValue(KEY, "{}");
    }

    @Override public @NotNull String getId() { return "json.atlas.settings"; }
    @Override public @NotNull String getDisplayName() { return "JSON Atlas"; }

    @Override
    public JComponent createComponent() {
        var form = FormBuilder.createFormBuilder();
        choices(form, "theme", "Preview theme:", new Choice("system", "Follow IDE"), new Choice("light", "Light"), new Choice("dark", "Dark"));
        checkbox(form, "legacyTreeLayout", "Use horizontal tree layout");
        choices(form, "defaultLevels", "Default expansion levels:", 0, 1, 2, 3);
        choices(form, "branchLineAction", "Double-click a branch line:", new Choice("jump", "Jump to parent"),
            new Choice("collapse", "Jump and collapse"), new Choice("off", "Do nothing"));
        checkbox(form, "nodeSelectionStyle", "Outline the selected node");
        choices(form, "indexBase", "First displayed array index:", 0, 1);
        checkbox(form, "underlineArrayIndexes", "Underline array indexes");
        checkbox(form, "ignoreArrayIndexesOnHide", "Ignore indexes when temporarily hiding nodes");
        checkbox(form, "limitValueHeight", "Limit the displayed height of long values");
        choices(form, "valueMaxLines", "Maximum displayed value lines:", 6, 3, 10, 20);
        checkbox(form, "jsonlWrapArray", "Show JSON Lines records as an array");
        checkbox(form, "strictJsonl", "Reject JSON Lines containing invalid records or comments");
        checkbox(form, "vimEditing", "Enable Vim-style shortcuts");
        table = new JBTable(new DefaultTableModel(new String[]{"Node menu item", "Show"}, 0) {
            @Override public Class<?> getColumnClass(int column) { return column == 1 ? Boolean.class : String.class; }
            @Override public boolean isCellEditable(int row, int column) { return column == 1; }
        });
        table.setSelectionMode(ListSelectionModel.SINGLE_SELECTION);
        table.setPreferredScrollableViewportSize(new java.awt.Dimension(300, 110));
        var buttons = new JPanel();
        for (int delta : new int[]{-1, 1}) {
            var move = new JButton(delta < 0 ? "Move Up" : "Move Down");
            move.addActionListener(event -> moveRow(delta));
            buttons.add(move);
        }
        form.addLabeledComponent("Node menu:", new JBScrollPane(table)).addComponent(buttons);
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

    @Override public boolean isModified() { return panel != null && !values().equals(baseline); }

    @Override
    public void apply() {
        if (table.isEditing()) table.getCellEditor().stopCellEditing();
        baseline = values();
        PropertiesComponent.getInstance().setValue(KEY, baseline.toString());
        ApplicationManager.getApplication().getMessageBus().syncPublisher(CHANGED).changed();
    }

    @Override
    public void disposeUIResources() {
        fields.clear();
        table = null;
        panel = null;
    }
}
