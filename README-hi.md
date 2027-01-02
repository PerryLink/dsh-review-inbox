# dsh-review-inbox

[简体中文](README.md) | [English](README-en.md) | [繁體中文](README-zh-TW.md) | [日本語](README-ja.md) | [한국어](README-ko.md) | **हिन्दी** | [Español](README-es.md) | [Português](README-pt.md) | [Français](README-fr.md) | [Deutsch](README-de.md) | [Русский](README-ru.md)

**DeepSeek Harness `dsh-auto-review` फ़ॉलबैक और `dsh-permission-rules` `ask` इवेंट्स के लिए स्थानीय मानव-अपवाद कतार: केवल अनुमति-सूचीबद्ध `evidence` और वैकल्पिक SHA-256 `toolArgsHash` सहेजता है, कच्चे टूल तर्क कभी नहीं सहेजता।**

> संगतता: DSH `>=0.4.0-rc.1 <0.5.0-0` (`0.4.1-alpha.1` PTC डिफ़ॉल्ट मोड अनुकूलित) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · शून्य रनटाइम निर्भरताएँ

## त्वरित शुरुआत

DeepSeek Harness प्रोफ़ाइल में प्लगइन इंस्टॉल करें:

```bash
dsh plugin --profile web add dsh-review-inbox
```

CLI से अस्थायी या लक्षित `DSH_HOME` में आइटम देखें और हल करें:

```bash
node bin/dsh-review-inbox.mjs list --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs show <id> --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
```

## मुख्य क्षमताएँ

- **चार होस्ट टूल + समकक्ष CLI**: `review_inbox_add`, `review_inbox_list`, `review_inbox_show`, और `review_inbox_resolve` को पंजीकृत करता है और `dsh-review-inbox` CLI के साथ समान सत्यापन इंजन साझा करता है।
- **अपेंड-ओनली स्थानीय भंडारण**: अनन्य `wx` लॉक के साथ `$DSH_HOME/storages/dsh-review-inbox/items.jsonl` में JSONL स्नैपशॉट जोड़ता है।
- **डुप्लिकेट हटाना और अपरिवर्तनीय निर्णय**: खुले डुप्लिकेट हटाता है और `approve`, `reject`, या `supersede` को नए स्नैपशॉट के रूप में सहेजता है।
- **कड़ी गोपनीयता सीमा**: `additionalProperties: false` लागू करता है और कच्चे टूल तर्क कभी स्वीकार नहीं करता।
- **पैसिव इंजेशन**: होस्ट `session/event` से `autoReview/verdict` और `permissionRules/decision` स्वतंत्र रूप से सुनता है।

## कमांड और टूल

| सतह | नाम | उद्देश्य |
| --- | --- | --- |
| Agent टूल | `review_inbox_add` | अपवाद आइटम कतार में जोड़ें |
| Agent टूल | `review_inbox_list` | स्थिति, स्रोत या सत्र के अनुसार सूची देखें |
| Agent टूल | `review_inbox_show` | `id` द्वारा एकल स्नैपशॉट देखें |
| Agent टूल | `review_inbox_resolve` | `approve`, `reject`, या `supersede` निर्णय दर्ज करें |
| CLI | `dsh-review-inbox` | `--home <dir>` के साथ `list` / `show` / `resolve` / `add` चलाएँ |

## कॉन्फ़िगरेशन

कोई अतिरिक्त कॉन्फ़िगरेशन कुंजी आवश्यक नहीं है; `cordis.patch.yml` (Cordis ID: `perrylink-review-inbox`) स्वतः सक्रिय होता है। भंडारण रूट के लिए `DSH_HOME` या `--home` सेट करें। विवरण के लिए [docs/configuration.md](docs/configuration.md) देखें।

## सुरक्षा सीमाएँ और ज्ञात सीमाएँ

- शून्य नेटवर्क कॉल, शून्य मॉडल कॉल (कोई webhook, IM या ईमेल नहीं)।
- आइटम हल करना केवल मानव निर्णय दर्ज करता है; यह अवरुद्ध टूल कॉल को पुनः नहीं चलाता।
- सीमित MVP दायरा: कोई SLA, स्वामी असाइनमेंट, टिप्पणी थ्रेड या Web UI नहीं।

## विकास और लाइसेंस

```bash
pnpm run check
```

[Apache-2.0](LICENSE) लाइसेंस के तहत प्रकाशित। Community plugin, not affiliated with DeepSeek.
