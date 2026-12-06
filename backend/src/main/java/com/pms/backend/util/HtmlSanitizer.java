package com.pms.backend.util;

import org.owasp.html.HtmlPolicyBuilder;
import org.owasp.html.PolicyFactory;

public final class HtmlSanitizer {

    private static final PolicyFactory SAFE_HTML_POLICY = new HtmlPolicyBuilder()
            .allowElements("b", "i", "em", "strong", "u", "s", "p", "br", "ul", "ol", "li", "code", "pre", "blockquote", "a")
            .allowAttributes("href").onElements("a")
            .allowStandardUrlProtocols()
            .requireRelNofollowOnLinks()
            .toFactory();

    private HtmlSanitizer() {}

    /**
     * Sanitizes input string using OWASP Java HTML Sanitizer whitelist policy,
     * stripping dangerous tags/attributes such as &lt;script&gt;, &lt;iframe&gt;, &lt;svg/onload=...&gt;.
     */
    public static String sanitize(String input) {
        if (input == null || input.isBlank()) {
            return input;
        }
        return SAFE_HTML_POLICY.sanitize(input);
    }
}
