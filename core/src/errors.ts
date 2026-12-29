export type ErrorCode =
  | 'not-container' // не файл сховища
  | 'unsupported-version'
  | 'wrong-vault' // файл іншого сховища
  | 'damaged' // обрізаний або змінений файл
  | 'invalid' // розшифровано, але вміст не відповідає формату
  | 'wrong-secret' // неправильний пароль або ключ відновлення
  | 'bad-recovery-key' // друкарська помилка в ключі відновлення
  | 'key-file-needed' // пароля замало, потрібен ще файл-ключ
  | 'wrong-key-file' // файл-ключ від іншої бази або замінений
  | 'bad-key-file' // це не файл-ключ або його змінено
  | 'weak-password'
  | 'vault-exists'
  | 'folder-not-empty'
  | 'conflict' // поле в конфлікті; потрібне явне рішення
  | 'deleted'
  | 'write-mismatch' // прочитане після запису не збіглося
  | 'timeout'; // папка не відповідає

/** Помилка з машинним кодом. Текст для користувача формує інтерфейс. */
export class CoreError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'CoreError';
    this.code = code;
  }
}
