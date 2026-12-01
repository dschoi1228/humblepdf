//! Web links in a PDF (M17, D52). The app makes no network request: a link the user has
//! confirmed is handed to the system's default browser or mail program, and only for
//! `http`, `https` and `mailto` addresses.

/// Longest address handed over; a longer one is refused.
const MAX_LEN: usize = 4096;

/// True for an address the app may hand to the system: `http://`, `https://` (with a host)
/// or `mailto:`, without spaces or control characters.
pub fn allowed_link(url: &str) -> bool {
    if url.is_empty() || url.len() > MAX_LEN {
        return false;
    }
    if url.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return false;
    }
    let lower = url.to_ascii_lowercase();
    if let Some(rest) = lower
        .strip_prefix("https://")
        .or_else(|| lower.strip_prefix("http://"))
    {
        // A host must follow: not empty, not another scheme or a path.
        let host = rest.split(['/', '?', '#']).next().unwrap_or("");
        return !host.is_empty() && !host.starts_with(':') && !host.starts_with('@');
    }
    lower.strip_prefix("mailto:").is_some_and(|r| !r.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn web_and_mail_addresses_are_allowed() {
        for url in [
            "https://example.com",
            "HTTPS://Example.com/a?b=1#c",
            "http://example.com:8080/path",
            "mailto:someone@example.com",
            "https://user@example.com/",
        ] {
            assert!(allowed_link(url), "{url}");
        }
    }

    #[test]
    fn other_schemes_and_odd_addresses_are_refused() {
        for url in [
            "",
            "file:///C:/Windows/System32/cmd.exe",
            "C:\\Windows\\notepad.exe",
            "javascript:alert(1)",
            "ms-settings:privacy",
            "https://",
            "https:///path",
            "http://:80",
            "https://exa mple.com",
            "https://example.com/\n",
            "mailto:",
            "ftp://example.com",
            "\\\\server\\share\\file.exe",
        ] {
            assert!(!allowed_link(url), "{url:?}");
        }
        assert!(!allowed_link(&format!(
            "https://example.com/{}",
            "a".repeat(MAX_LEN)
        )));
    }
}
