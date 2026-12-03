package uz.az.javalab;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.List;

/**
 * String experiments. Each one really runs on this JVM: the results ({@code ==}, {@code equals})
 * and the objects the variables point to are sent to the UI. The UI groups them by identityHashCode
 * and draws which object lives in the String pool and which one is an ordinary heap object.
 *
 * Written in Java because compile-time constants ({@code "hel" + "lo"}, a {@code final} variable)
 * must follow javac's own rules. Texts are in two languages: Uzbek (uz) and English (en).
 */
public final class StringLab {
    private StringLab() {}

    public static final class Var {
        public final String name;
        public final Object ref;
        Var(String name, Object ref) { this.name = name; this.ref = ref; }
    }

    /** A text in two languages. */
    public static final class Text {
        public final String uz, en;
        Text(String uz, String en) { this.uz = uz; this.en = en; }
        public String get(String lang) { return "en".equals(lang) ? en : uz; }
    }

    public static final class Experiment {
        public final String id, level, answer;
        public final Text title, question, code, explain;
        public final List<String> options, results;
        public final List<Var> vars;

        Experiment(String id, String level, Text title, Text question, Text code,
                   List<String> options, String answer, List<String> results, Text explain, List<Var> vars) {
            this.id = id; this.level = level; this.title = title; this.question = question; this.code = code;
            this.options = options; this.answer = answer; this.results = results; this.explain = explain; this.vars = vars;
        }
    }

    // --- Looking inside a String (needs --add-opens java.base/java.lang=ALL-UNNAMED) ---
    private static Field VALUE, CODER;
    static {
        try {
            VALUE = String.class.getDeclaredField("value"); VALUE.setAccessible(true);
            CODER = String.class.getDeclaredField("coder"); CODER.setAccessible(true);
        } catch (Throwable t) { VALUE = null; CODER = null; }
    }

    /** The String's internal byte[] (or null if the JVM doesn't allow access). */
    public static byte[] valueArray(String s) {
        try { return VALUE == null ? null : (byte[]) VALUE.get(s); } catch (Throwable t) { return null; }
    }

    /** Compact strings (Java 9+): LATIN1 uses 1 byte per character, UTF16 uses 2. */
    public static String coder(String s) {
        try { return CODER == null ? null : (CODER.getByte(s) == 0 ? "LATIN1" : "UTF16"); } catch (Throwable t) { return null; }
    }

    private static Var v(String n, Object r) { return new Var(n, r); }
    private static Text t(String uz, String en) { return new Text(uz, en); }
    private static Text same(String s) { return new Text(s, s); }
    private static String r(String expr, Object value) { return expr + "  →  " + value; }
    private static final List<String> TF = List.of("true", "false");

    @SuppressWarnings({"StringEquality", "NumberEquality", "StringOperationCanBeSimplified", "UnnecessaryBoxing", "ConstantValue"})
    public static List<Experiment> run() {
        List<Experiment> out = new ArrayList<>();

        { // 1
            String a = "hello";
            String b = "hello";
            out.add(new Experiment("literal", "easy",
                t("Ikki bir xil literal", "Two identical literals"),
                t("a == b nima chiqaradi?", "What does a == b print?"),
                same("""
                String a = "hello";
                String b = "hello";
                System.out.println(a == b);"""),
                TF, String.valueOf(a == b), List.of(r("a == b", a == b)),
                t("Literal'lar String pool'da faqat bir marta saqlanadi. Ikkinchi \"hello\" yangi obyekt yaratmaydi — pool'dagi tayyor obyekt qaytariladi. a va b bitta manzilga ishora qiladi.",
                  "Literals are stored in the String pool only once. The second \"hello\" does not create a new object — the existing pooled object is returned. a and b point to the same address."),
                List.of(v("a", a), v("b", b))));
        }
        { // 2
            String a = "hello";
            String c = new String("hello");
            out.add(new Experiment("new", "easy",
                same("new String(...)"),
                t("a == c nima chiqaradi?", "What does a == c print?"),
                same("""
                String a = "hello";
                String c = new String("hello");
                System.out.println(a == c);
                System.out.println(a.equals(c));"""),
                TF, String.valueOf(a == c), List.of(r("a == c", a == c), r("a.equals(c)", a.equals(c))),
                t("new har doim heap'da YANGI obyekt yaratadi, shuning uchun == false. equals() esa mazmunni solishtiradi — true. Qiziq joyi: diagrammada ko'ring, c ichidagi byte[] massivi nusxalanmagan — u a bilan bir xil massivni ulashadi.",
                  "new always creates a NEW object on the heap, so == is false. equals() compares content — true. The interesting part: look at the diagram — c's internal byte[] was not copied, it shares the same array with a."),
                List.of(v("a", a), v("c", c))));
        }
        { // 3
            String a = "hello";
            String c = new String("hello");
            String d = c.intern();
            out.add(new Experiment("intern", "medium",
                same("intern()"),
                t("a == d nima chiqaradi?", "What does a == d print?"),
                same("""
                String a = "hello";
                String c = new String("hello");
                String d = c.intern();
                System.out.println(a == d);
                System.out.println(c == d);"""),
                TF, String.valueOf(a == d), List.of(r("a == d", a == d), r("c == d", c == d)),
                t("intern() pool'dan shu mazmundagi obyektni qidiradi: topsa — o'shani qaytaradi, topmasa — joriy obyektni pool'ga qo'shadi. \"hello\" allaqachon pool'da bor, shuning uchun d aynan a bilan bir obyekt. c esa heap'da alohida qoladi.",
                  "intern() looks up an object with the same content in the pool: if found, it returns it; otherwise it adds the current object to the pool. \"hello\" is already pooled, so d is exactly the same object as a. c stays a separate heap object."),
                List.of(v("a", a), v("c", c), v("d", d))));
        }
        { // 4
            String a = "hello";
            String e = "hel" + "lo";
            out.add(new Experiment("const", "medium",
                t("Literal + literal", "Literal + literal"),
                t("a == e nima chiqaradi?", "What does a == e print?"),
                same("""
                String a = "hello";
                String e = "hel" + "lo";
                System.out.println(a == e);"""),
                TF, String.valueOf(a == e), List.of(r("a == e", a == e)),
                t("Ikkala qism ham literal — javac ularni kompilyatsiya vaqtida birlashtirib, .class faylga tayyor \"hello\" yozadi. Runtime'da hech qanday birlashtirish yo'q, natija pool'dagi o'sha obyekt.",
                  "Both parts are literals — javac concatenates them at compile time and writes a ready-made \"hello\" into the .class file. There is no concatenation at runtime; the result is the same pooled object."),
                List.of(v("a", a), v("e", e))));
        }
        { // 5
            String a = "hello";
            String h = "hel";
            String f = h + "lo";
            out.add(new Experiment("runtime", "medium",
                t("O'zgaruvchi + literal", "Variable + literal"),
                t("a == f nima chiqaradi?", "What does a == f print?"),
                same("""
                String a = "hello";
                String h = "hel";
                String f = h + "lo";
                System.out.println(a == f);"""),
                TF, String.valueOf(a == f), List.of(r("a == f", a == f), r("a.equals(f)", a.equals(f))),
                t("h — oddiy o'zgaruvchi, uning qiymati faqat runtime'da ma'lum. Birlashtirish runtime'da bajariladi (Java 9+: invokedynamic → StringConcatFactory) va natija heap'da yangi obyekt bo'ladi. Pool'ga avtomatik tushmaydi.",
                  "h is a plain variable, its value is only known at runtime. The concatenation happens at runtime (Java 9+: invokedynamic → StringConcatFactory) and the result is a new heap object. It is not pooled automatically."),
                List.of(v("a", a), v("h", h), v("f", f))));
        }
        { // 6
            String a = "hello";
            final String H = "hel";
            String g = H + "lo";
            out.add(new Experiment("final", "hard",
                t("final o'zgaruvchi + literal", "final variable + literal"),
                t("a == g nima chiqaradi?", "What does a == g print?"),
                same("""
                String a = "hello";
                final String H = "hel";
                String g = H + "lo";
                System.out.println(a == g);"""),
                TF, String.valueOf(a == g), List.of(r("a == g", a == g)),
                t("final + literal bilan initsializatsiya qilingan o'zgaruvchi \"constant variable\" hisoblanadi. javac H ni \"hel\" bilan almashtiradi va \"hel\" + \"lo\" ni kompilyatsiyada birlashtiradi. Natija — yana pool'dagi \"hello\". 5-tajribadan farqi faqat final so'zida!",
                  "A final variable initialized with a literal is a \"constant variable\". javac replaces H with \"hel\" and folds \"hel\" + \"lo\" at compile time. The result is the pooled \"hello\" again. The only difference from experiment 5 is the word final!"),
                List.of(v("a", a), v("H", H), v("g", g))));
        }
        { // 7
            String a = "hello";
            String h = "hel";
            String i = (h + "lo").intern();
            out.add(new Experiment("intern-runtime", "medium",
                t("Runtime natijani intern qilish", "Interning a runtime result"),
                t("a == i nima chiqaradi?", "What does a == i print?"),
                same("""
                String a = "hello";
                String h = "hel";
                String i = (h + "lo").intern();
                System.out.println(a == i);"""),
                TF, String.valueOf(a == i), List.of(r("a == i", a == i)),
                t("h + \"lo\" heap'da vaqtinchalik obyekt yaratadi, intern() esa pool'dagi \"hello\" ni qaytaradi. Vaqtinchalik obyektga hech kim ishora qilmaydi — keyingi GC'da yig'iladi.",
                  "h + \"lo\" creates a temporary heap object, and intern() returns the pooled \"hello\". Nothing references the temporary object — it is collected by the next GC."),
                List.of(v("a", a), v("h", h), v("i", i))));
        }
        { // 8
            String a = "hello";
            String j = new StringBuilder("hel").append("lo").toString();
            out.add(new Experiment("builder", "easy",
                same("StringBuilder.toString()"),
                t("a == j nima chiqaradi?", "What does a == j print?"),
                same("""
                String a = "hello";
                String j = new StringBuilder("hel")
                        .append("lo").toString();
                System.out.println(a == j);"""),
                TF, String.valueOf(a == j), List.of(r("a == j", a == j), r("a.equals(j)", a.equals(j))),
                t("toString() har chaqirilganda heap'da yangi String yaratadi (o'zining byte[] nusxasi bilan). Shuning uchun String'larni hech qachon == bilan solishtirmang — equals() ishlating.",
                  "Every toString() call creates a new String on the heap (with its own copy of the byte[]). That's why you should never compare Strings with == — use equals()."),
                List.of(v("a", a), v("j", j))));
        }
        { // 9
            String lit = "java";
            String s = new String("java");
            out.add(new Experiment("count", "hard",
                t("Nechta obyekt yaratiladi?", "How many objects are created?"),
                t("new String(\"java\") nechta String obyekti yaratadi?", "How many String objects does new String(\"java\") create?"),
                t("""
                String s = new String("java");
                // "java" literali bu kodda birinchi marta
                // uchrayapti deb hisoblang""", """
                String s = new String("java");
                // assume the "java" literal appears
                // for the first time here"""),
                List.of("1", "2", "3"), "2",
                List.of(r("s == \"java\"", s == lit), r("valueArray(s) == valueArray(\"java\")", valueArray(s) != null && valueArray(s) == valueArray(lit))),
                t("Ikkita: (1) \"java\" literali class yuklanib, ldc birinchi bajarilganda pool'ga tushadi; (2) new heap'da yana bitta String yaratadi. Agar \"java\" pool'da oldindan bo'lsa — faqat bitta yangi obyekt. byte[] massivi esa bitta va ikkalasi uni ulashadi.",
                  "Two: (1) the \"java\" literal goes into the pool when its ldc instruction first runs; (2) new creates one more String on the heap. If \"java\" was already pooled — only one new object. The byte[] array is a single one, shared by both."),
                List.of(v("\"java\"", lit), v("s", s))));
        }
        { // 10
            String lat = "salom";
            String cyr = "салом";
            byte[] lv = valueArray(lat), cv = valueArray(cyr);
            String ans = (lv == null ? "?" : lv.length) + " / " + (cv == null ? "?" : cv.length);
            out.add(new Experiment("compact", "hard",
                t("Compact strings (Java 9+)", "Compact strings (Java 9+)"),
                t("Har ikkala satr 5 belgi. Xotirada nechta bayt egallaydi? (lotin / kirill)", "Both strings have 5 characters. How many bytes do they take in memory? (Latin / Cyrillic)"),
                t("""
                String lat = "salom";   // lotin
                String cyr = "салом";   // kirill
                // lat.length() == cyr.length() == 5""", """
                String lat = "salom";   // Latin
                String cyr = "салом";   // Cyrillic
                // lat.length() == cyr.length() == 5"""),
                List.of("5 / 5", "5 / 10", "10 / 10"), ans,
                List.of(r("lat: byte[].length", lv == null ? "?" : lv.length) + "  (" + coder(lat) + ")",
                        r("cyr: byte[].length", cv == null ? "?" : cv.length) + "  (" + coder(cyr) + ")"),
                t("Java 9 dan beri String ichida char[] emas, byte[] + coder maydoni bor. Barcha belgilar Latin-1 ga sig'sa — har biri 1 bayt (LATIN1). Bitta ham sig'maydigan belgi bo'lsa — butun satr 2 baytdan (UTF16). Ingliz/lotin matnlarda xotira 2 barobar tejaladi.",
                  "Since Java 9 a String holds a byte[] plus a coder field instead of a char[]. If every character fits in Latin-1, each takes 1 byte (LATIN1). If even one doesn't fit, the whole string uses 2 bytes per char (UTF16). Latin-script text uses half the memory."),
                List.of(v("lat", lat), v("cyr", cyr))));
        }
        { // 11
            Integer x1 = 127, x2 = 127;
            Integer y1 = 128, y2 = 128;
            out.add(new Experiment("integer", "hard",
                t("Bonus: Integer keshi", "Bonus: the Integer cache"),
                t("x1 == x2 va y1 == y2 nima chiqaradi?", "What do x1 == x2 and y1 == y2 print?"),
                same("""
                Integer x1 = 127, x2 = 127;
                Integer y1 = 128, y2 = 128;
                System.out.println(x1 == x2);
                System.out.println(y1 == y2);"""),
                List.of("true / true", "true / false", "false / false"), (x1 == x2) + " / " + (y1 == y2),
                List.of(r("x1 == x2", x1 == x2), r("y1 == y2", y1 == y2)),
                t("Autoboxing Integer.valueOf() ni chaqiradi. U -128..127 oralig'idagi qiymatlar uchun oldindan yaratilgan IntegerCache obyektlarini qaytaradi, undan tashqarida esa har safar yangi obyekt yaratadi. String pool'ga o'xshash g'oya, lekin boshqa mexanizm.",
                  "Autoboxing calls Integer.valueOf(). For values in -128..127 it returns pre-created IntegerCache objects; outside that range it creates a new object every time. A similar idea to the String pool, but a different mechanism."),
                List.of(v("x1", x1), v("x2", x2), v("y1", y1), v("y2", y2))));
        }
        return out;
    }
}
