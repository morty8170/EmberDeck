import java.lang.reflect.Constructor;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.Arrays;
import java.util.Comparator;

/**
 * A small test runner without JUnit (no dependency): runs every method named test* without parameters of the classes
 * named on the command line, prints one line per test and "n passed, m failed". Exit code 0 only when at least one test
 * ran and none failed. Used by scripts/android/Test-AndroidLogic.ps1.
 */
public final class TestRunner {
    private TestRunner() {
    }

    public static void main(String[] args) throws Exception {
        int passed = 0;
        int failed = 0;
        for (String name : args) {
            Class<?> type = Class.forName(name);
            Method[] methods = type.getDeclaredMethods();
            Arrays.sort(methods, Comparator.comparing(Method::getName));
            for (Method method : methods) {
                if (!method.getName().startsWith("test") || method.getParameterCount() != 0) {
                    continue;
                }
                String label = type.getSimpleName() + "." + method.getName();
                try {
                    Object instance = null;
                    if (!Modifier.isStatic(method.getModifiers())) {
                        Constructor<?> constructor = type.getDeclaredConstructor();
                        constructor.setAccessible(true);
                        instance = constructor.newInstance();
                    }
                    method.setAccessible(true);
                    method.invoke(instance);
                    passed++;
                    System.out.println("PASS  " + label);
                } catch (InvocationTargetException e) {
                    failed++;
                    System.out.println("FAIL  " + label + ": " + e.getCause());
                }
            }
        }
        System.out.println(passed + " passed, " + failed + " failed");
        System.exit(failed == 0 && passed > 0 ? 0 : 1);
    }
}
