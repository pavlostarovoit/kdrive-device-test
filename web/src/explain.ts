/** Пояснення помилок ядра людською мовою. */
import { CoreError } from '../../core/src/index.ts';

export function explain(e: unknown): string {
  const code = e instanceof CoreError ? e.code : '';
  const text: Record<string, string> = {
    'not-container': 'Це не файл бази. Потрібен файл із закінченням .prtb або .prtb.txt.', damaged: 'Файл пошкоджено або завантажено не повністю. Збережіть його ще раз.',
    'wrong-vault': 'Це файл іншої бази. Об\'єднати можна лише копії однієї бази.', 'wrong-secret': 'Пароль не підходить.', 'key-file-needed': 'Потрібен ще файл-ключ.', 'wrong-key-file': 'Файл-ключ не від цієї бази або його вже замінили.', 'bad-key-file': 'Це не файл-ключ або його змінено.', 'bad-recovery-key': 'У ключі відновлення є друкарська помилка.',
    conflict: 'Цей файл старіший за той, що вже додано. Попросіть новий.', 'unsupported-version': 'Файл створено новішою версією застосунку. Оновіть застосунок.', invalid: 'Вміст файлу не відповідає формату.',
  };
  return text[code] ?? 'Не вдалося прочитати файл.';
}
