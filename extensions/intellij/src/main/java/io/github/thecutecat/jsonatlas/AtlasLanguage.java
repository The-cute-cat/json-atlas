package io.github.thecutecat.jsonatlas;

import com.intellij.DynamicBundle;

final class AtlasLanguage {
    private AtlasLanguage() {}

    static String tag() {
        var locale = DynamicBundle.getLocale();
        boolean simplified = "zh".equals(locale.getLanguage()) && switch (locale.getScript()) {
            case "Hans" -> true;
            case "" -> switch (locale.getCountry()) {
                case "", "CN", "SG" -> true;
                default -> false;
            };
            default -> false;
        };
        return simplified ? "zh-CN" : "en";
    }

    static String text(String english, String chinese) {
        return "zh-CN".equals(tag()) ? chinese : english;
    }
}
