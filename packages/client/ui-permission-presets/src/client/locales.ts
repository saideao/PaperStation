/** `settings.permission` namespace dictionaries (the Permission row's copy). */

/** Locale namespace shared by both current-session permission pickers. */
export const PERMISSION_ACCESS_NS = 'permission.access'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'title': '权限',
  'description': '新对话默认的权限模式',
  'loading': '加载中',
  'unavailable': '不可用',
  'preset.auto': '自动',
  'confirm.title': '确认启用完全权限？',
  'confirm.description': '启用完全权限后，新任务将减少确认步骤，并且可以直接执行更多操作，包括敏感操作、文件修改或外部命令。仅建议在你信任后续任务时使用。',
  'confirm.acknowledge': '我已了解风险，并愿意继续',
  'confirm.cancel': '取消',
  'confirm.enable': '启用完全权限',
} satisfies Record<string, string>

/** The settings.permission namespace key union. */
export type PermissionSettingsKey = keyof typeof zh

/** English dictionary, checked complete against the zh key set. */
export const en = {
  'title': 'Permission',
  'description': 'Choose the default permission mode for new sessions',
  'loading': 'Loading',
  'unavailable': 'Unavailable',
  'preset.auto': 'Auto',
  'confirm.title': 'Enable Full access?',
  'confirm.description': 'Full access lets new sessions reduce confirmation steps and perform more actions directly, including sensitive operations, file changes, or external commands. Only use it when you trust subsequent tasks.',
  'confirm.acknowledge': 'I understand the risks and want to continue',
  'confirm.cancel': 'Cancel',
  'confirm.enable': 'Enable Full access',
} satisfies Record<PermissionSettingsKey, string>

/** Simplified Chinese dictionary for the current-session popup gate. */
export const accessZh = {
  'mode': '访问模式，当前：{name}',
  'close': '关闭',
  'sandbox.read-only': '只能读取文件，不能修改。',
  'sandbox.workspace-write': '只能修改工作区及获准的临时目录内的文件。',
  'sandbox.danger-full-access': '不受沙箱限制，可以读写这台电脑上的任何文件。',
  'confirm.title': '确认启用完全权限？',
  'withScope': '{scope}{detail}',
  'confirm.description': '启用完全权限后，智能体将减少确认步骤，并且可以直接执行更多操作，包括敏感操作、文件修改或外部命令。仅建议在你信任当前任务时使用。',
  'confirm.acknowledge': '我已了解风险，并愿意继续',
  'confirm.cancel': '取消',
  'confirm.enable': '启用完全权限',
  'auto.label': zh['preset.auto'],
  'auto.badge': '',
  'auto.workspaceDescription': '和工作区内修改一样只能改工作区内的文件；有风险的操作会先让模型审查（多一次模型调用），拦下的交给你决定。',
  'auto.description': '当前模型会审查有风险的工具调用。审查会多一次模型调用，拦下的操作交给你决定。',
  'auto.confirm.title': '确认使用「自动」？',
  'auto.confirm.description': '审查可能误放行或误拦截。',
  'auto.confirm.acknowledge': '我已了解这些风险，并愿意继续',
  'auto.confirm.enable': '使用「自动」',
} satisfies Record<string, string>

/** Current-session popup-gate key union. */
export type PermissionAccessKey = keyof typeof accessZh

/** English dictionary for the current-session popup gate. */
export const accessEn = {
  'mode': 'Access mode, current: {name}',
  'close': 'Close',
  'sandbox.read-only': 'Can read files but not change them.',
  'sandbox.workspace-write': 'Can only change files in the workspace and approved temporary folders.',
  'sandbox.danger-full-access': 'No sandbox: can read and change any file on this computer.',
  'confirm.title': 'Enable Full access?',
  'withScope': '{scope} {detail}',
  'confirm.description': 'Full access reduces confirmation steps and lets the agent perform more actions directly, including sensitive operations, file changes, or external commands. Only use it when you trust the current task.',
  'confirm.acknowledge': 'I understand the risks and want to continue',
  'confirm.cancel': 'Cancel',
  'confirm.enable': 'Enable Full access',
  'auto.label': en['preset.auto'],
  'auto.badge': '',
  'auto.workspaceDescription': 'Same file limits as Workspace write; risky actions are checked by the model first (one extra model call), and anything it stops is left to you.',
  'auto.description': 'The current model reviews risky tool calls. A review adds one model call, and you decide whether to allow any call it blocks.',
  'auto.confirm.title': 'Use Auto?',
  'auto.confirm.description': 'The review can wrongly allow or block an action.',
  'auto.confirm.acknowledge': 'I understand these risks and want to continue',
  'auto.confirm.enable': 'Use Auto',
} satisfies Record<PermissionAccessKey, string>

/** Japanese copy, checked against the English keys. */
export const ja = {
  'title': '権限',
  'description': '新しいセッションのデフォルトの権限モードを選択',
  'loading': '読み込み中',
  'unavailable': '利用不可',
  'preset.auto': '自動',
  'confirm.title': 'フルアクセスを有効にしますか？',
  'confirm.description': 'フルアクセスでは、新しいセッションで確認ステップが減り、機密操作・ファイル変更・外部コマンドなど多くの操作を直接実行できるようになります。以降のタスクを信頼できる場合にのみ使用してください。',
  'confirm.acknowledge': 'リスクを理解し、続行します',
  'confirm.cancel': 'キャンセル',
  'confirm.enable': 'フルアクセスを有効にする',
} satisfies Record<keyof typeof en, string>

/** Spanish dictionary, checked against the English keys. */
export const es = {
  'title': 'Permiso',
  'description': 'Elija el modo de permiso predeterminado para nuevas sesiones',
  'loading': 'Cargando',
  'unavailable': 'No disponible',
  'preset.auto': 'Automático',
  'confirm.title': '¿Habilitar acceso completo?',
  'confirm.description': 'El acceso completo permite que las nuevas sesiones reduzcan los pasos de confirmación y realicen más acciones directamente, incluidas operaciones confidenciales, cambios de archivos o comandos externos. Úselo sólo cuando confíe en las tareas posteriores.',
  'confirm.acknowledge': 'Entiendo los riesgos y quiero continuar.',
  'confirm.cancel': 'Cancelar',
  'confirm.enable': 'Habilitar acceso completo',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  'title': 'Autorisation',
  'description': "Choisissez le mode d'autorisation par défaut pour les nouvelles sessions",
  'loading': 'Chargement',
  'unavailable': 'Indisponible',
  'preset.auto': 'Automatique',
  'confirm.title': "Activer l'accès complet ?",
  'confirm.description': "L'accès complet permet aux nouvelles sessions de réduire les étapes de confirmation et d'effectuer directement davantage d'actions, notamment des opérations sensibles, des modifications de fichiers ou des commandes externes. Utilisez-le uniquement lorsque vous faites confiance aux tâches suivantes.",
  'confirm.acknowledge': 'Je comprends les risques et je veux continuer',
  'confirm.cancel': 'Annuler',
  'confirm.enable': "Activer l'accès complet",
} satisfies Record<keyof typeof en, string>

/** German dictionary, checked against the English keys. */
export const de = {
  'title': 'Erlaubnis',
  'description': 'Wählen Sie den Standardberechtigungsmodus für neue Sitzungen',
  'loading': 'Laden',
  'unavailable': 'Nicht verfügbar',
  'preset.auto': 'Automatisch',
  'confirm.title': 'Vollzugriff aktivieren?',
  'confirm.description': 'Durch den vollständigen Zugriff können neue Sitzungen die Bestätigungsschritte reduzieren und mehr Aktionen direkt ausführen, einschließlich vertraulicher Vorgänge, Dateiänderungen oder externer Befehle. Verwenden Sie es nur, wenn Sie nachfolgenden Aufgaben vertrauen.',
  'confirm.acknowledge': 'Ich verstehe die Risiken und möchte weitermachen',
  'confirm.cancel': 'Abbrechen',
  'confirm.enable': 'Aktivieren Sie Vollzugriff',
} satisfies Record<keyof typeof en, string>

/** Russian dictionary, checked against the English keys. */
export const ru = {
  'title': 'Разрешение',
  'description': 'Выберите режим разрешений по умолчанию для новых сеансов',
  'loading': 'Загрузка',
  'unavailable': 'Недоступно',
  'preset.auto': 'Авто',
  'confirm.title': 'Включить полный доступ?',
  'confirm.description': 'Полный доступ позволяет новым сеансам сократить количество шагов подтверждения и напрямую выполнять больше действий, включая конфиденциальные операции, изменение файлов или внешние команды. Используйте его только в том случае, если вы доверяете последующим задачам.',
  'confirm.acknowledge': 'Я понимаю риски и хочу продолжить',
  'confirm.cancel': 'Отмена',
  'confirm.enable': 'Включить полный доступ',
} satisfies Record<keyof typeof en, string>

/** Portuguese dictionary, checked against the English keys. */
export const pt = {
  'title': 'Permissão',
  'description': 'Escolha o modo de permissão padrão para novas sessões',
  'loading': 'Carregando',
  'unavailable': 'Indisponível',
  'preset.auto': 'Automático',
  'confirm.title': 'Ativar acesso total?',
  'confirm.description': 'O acesso total permite que novas sessões reduzam as etapas de confirmação e executem mais ações diretamente, incluindo operações confidenciais, alterações de arquivos ou comandos externos. Use-o apenas quando confiar nas tarefas subsequentes.',
  'confirm.acknowledge': 'Entendo os riscos e quero continuar',
  'confirm.cancel': 'Cancelar',
  'confirm.enable': 'Ativar acesso total',
} satisfies Record<keyof typeof en, string>

/** Japanese copy, checked against the English keys. */
export const accessJa = {
  'mode': 'アクセスモード、現在: {name}',
  'close': '閉じる',
  'sandbox.read-only': 'ファイルの読み取りのみ可能で、変更はできません。',
  'sandbox.workspace-write': 'ファイルを変更できるのは、ワークスペースと許可された一時ディレクトリ内だけです。',
  'sandbox.danger-full-access': 'サンドボックスの制限なしで、このコンピューター上のどのファイルも読み書きできます。',
  'confirm.title': 'フルアクセスを有効にしますか？',
  'withScope': '{scope}{detail}',
  'confirm.description': 'フルアクセスでは確認ステップが減り、エージェントが機密操作・ファイル変更・外部コマンドなど多くの操作を直接実行できるようになります。現在のタスクを信頼できる場合にのみ使用してください。',
  'confirm.acknowledge': 'リスクを理解し、続行します',
  'confirm.cancel': 'キャンセル',
  'confirm.enable': 'フルアクセスを有効にする',
  'auto.label': '自動',
  'auto.badge': '',
  'auto.workspaceDescription': 'ファイルの変更範囲はワークスペース書き込みと同じです。リスクのある操作は先にモデルが確認し（モデルの追加呼び出しが1回必要）、止められた操作を許可するかはあなたが決めます。',
  'auto.description': '現在のモデルがリスクのあるツール呼び出しを確認します。確認にはモデルの追加呼び出しが1回必要です。確認で止められた呼び出しは、許可するかどうかをあなたが決めます。',
  'auto.confirm.title': '自動モードを使用しますか？',
  'auto.confirm.description': '確認によって、呼び出しが誤って許可またはブロックされることがあります。',
  'auto.confirm.acknowledge': 'これらのリスクを理解し、続行します',
  'auto.confirm.enable': '自動モードを使用する',
} satisfies Record<keyof typeof accessEn, string>

/** Spanish dictionary, checked against the English keys. */
export const accessEs = {
  'mode': 'Modo de acceso, actual: {name}',
  'close': 'Cerrar',
  'sandbox.read-only': 'Permite leer archivos, pero no modificarlos.',
  'sandbox.workspace-write': 'Solo se pueden modificar archivos del espacio de trabajo y de los directorios temporales permitidos.',
  'sandbox.danger-full-access': 'Sin entorno aislado: permite leer y modificar cualquier archivo de este equipo.',
  'confirm.title': '¿Habilitar acceso completo?',
  'withScope': '{scope} {detail}',
  'confirm.description': 'El acceso completo reduce los pasos de confirmación y permite al agente realizar más acciones directamente, incluidas operaciones confidenciales, cambios de archivos o comandos externos. Úselo solo cuando confíe en la tarea actual.',
  'confirm.acknowledge': 'Entiendo los riesgos y quiero continuar.',
  'confirm.cancel': 'Cancelar',
  'confirm.enable': 'Habilitar acceso completo',
  'auto.label': 'Auto',
  'auto.badge': '',
  'auto.workspaceDescription': 'Se aplican los mismos límites que en Escritura en el espacio de trabajo. El modelo revisa primero las acciones de riesgo (una llamada adicional al modelo) y tú decides qué hacer con las que detenga.',
  'auto.description': 'El modelo actual revisa las llamadas a herramientas que entrañan un riesgo. La revisión añade una llamada al modelo, y tú decides si permites las llamadas que bloquee.',
  'auto.confirm.title': '¿Usar el modo Auto?',
  'auto.confirm.description': 'La revisión puede permitir o bloquear una llamada por error.',
  'auto.confirm.acknowledge': 'Entiendo estos riesgos y quiero continuar',
  'auto.confirm.enable': 'Usar el modo Auto',
} satisfies typeof accessEn

/** French dictionary, checked against the English keys. */
export const accessFr = {
  'mode': "Mode d'accès, actuel : {name}",
  'close': 'Fermer',
  'sandbox.read-only': 'Permet de lire les fichiers, sans les modifier.',
  'sandbox.workspace-write': 'Seuls les fichiers de l’espace de travail et des répertoires temporaires autorisés peuvent être modifiés.',
  'sandbox.danger-full-access': 'Sans bac à sable : permet de lire et de modifier tout fichier sur cet ordinateur.',
  'confirm.title': "Activer l'accès complet ?",
  'withScope': '{scope} {detail}',
  'confirm.description': "L'accès complet réduit les étapes de confirmation et permet à l'agent d'effectuer directement davantage d'actions, notamment des opérations sensibles, des modifications de fichiers ou des commandes externes. Utilisez-le uniquement lorsque vous faites confiance à la tâche en cours.",
  'confirm.acknowledge': 'Je comprends les risques et je veux continuer',
  'confirm.cancel': 'Annuler',
  'confirm.enable': "Activer l'accès complet",
  'auto.label': 'Auto',
  'auto.badge': '',
  'auto.workspaceDescription': 'Les fichiers sont soumis aux mêmes limites qu’en mode Écriture dans l’espace de travail. Le modèle examine d’abord les actions à risque (un appel supplémentaire au modèle), puis vous décidez quoi faire de celles qu’il bloque.',
  'auto.description': 'Le modèle actuel examine les appels d’outils à risque. Cette vérification ajoute un appel au modèle, et vous décidez d’autoriser ou non les appels bloqués.',
  'auto.confirm.title': 'Utiliser le mode Auto\xa0?',
  'auto.confirm.description': 'La vérification peut autoriser ou bloquer un appel par erreur.',
  'auto.confirm.acknowledge': 'Je comprends ces risques et je veux continuer',
  'auto.confirm.enable': 'Utiliser le mode Auto',
} satisfies typeof accessEn

/** German dictionary, checked against the English keys. */
export const accessDe = {
  'mode': 'Zugriffsmodus, aktuell: {name}',
  'close': 'Schließen',
  'sandbox.read-only': 'Dateien können gelesen, aber nicht geändert werden.',
  'sandbox.workspace-write': 'Dateien können nur im Arbeitsbereich und in erlaubten temporären Verzeichnissen geändert werden.',
  'sandbox.danger-full-access': 'Ohne Sandbox: Alle Dateien auf diesem Computer können gelesen und geändert werden.',
  'confirm.title': 'Vollzugriff aktivieren?',
  'withScope': '{scope} {detail}',
  'confirm.description': 'Durch den Vollzugriff werden Bestätigungsschritte reduziert und der Agent kann mehr Aktionen direkt ausführen, einschließlich vertraulicher Vorgänge, Dateiänderungen oder externer Befehle. Verwenden Sie es nur, wenn Sie der aktuellen Aufgabe vertrauen.',
  'confirm.acknowledge': 'Ich verstehe die Risiken und möchte weitermachen',
  'confirm.cancel': 'Abbrechen',
  'confirm.enable': 'Aktivieren Sie Vollzugriff',
  'auto.label': 'Auto',
  'auto.badge': '',
  'auto.workspaceDescription': 'Für Dateien gelten dieselben Grenzen wie beim Schreiben im Arbeitsbereich. Das Modell prüft riskante Aktionen zuerst (ein zusätzlicher Modellaufruf); über blockierte Aktionen entscheiden Sie.',
  'auto.description': 'Das aktuelle Modell prüft riskante Tool-Aufrufe. Die Prüfung benötigt einen zusätzlichen Modellaufruf. Sie entscheiden, ob blockierte Aufrufe ausgeführt werden dürfen.',
  'auto.confirm.title': 'Auto-Modus verwenden?',
  'auto.confirm.description': 'Die Prüfung kann einen Aufruf irrtümlich zulassen oder blockieren.',
  'auto.confirm.acknowledge': 'Ich verstehe diese Risiken und möchte weitermachen',
  'auto.confirm.enable': 'Auto-Modus verwenden',
} satisfies typeof accessEn

/** Russian dictionary, checked against the English keys. */
export const accessRu = {
  'mode': 'Режим доступа, текущий: {name}',
  'close': 'Закрыть',
  'sandbox.read-only': 'Файлы можно читать, но нельзя изменять.',
  'sandbox.workspace-write': 'Изменять файлы можно только в рабочей области и разрешённых временных каталогах.',
  'sandbox.danger-full-access': 'Без песочницы: можно читать и изменять любые файлы на этом компьютере.',
  'confirm.title': 'Включить полный доступ?',
  'withScope': '{scope} {detail}',
  'confirm.description': 'Полный доступ сокращает количество шагов подтверждения и позволяет агенту напрямую выполнять больше действий, включая конфиденциальные операции, изменения файлов или внешние команды. Используйте его только в том случае, если вы доверяете текущей задаче.',
  'confirm.acknowledge': 'Я понимаю риски и хочу продолжить',
  'confirm.cancel': 'Отмена',
  'confirm.enable': 'Включить полный доступ',
  'auto.label': 'Авто',
  'auto.badge': '',
  'auto.workspaceDescription': 'Для файлов действуют те же ограничения, что и в режиме записи в рабочей области. Рискованные действия сначала проверяет модель (один дополнительный вызов модели), а решение по заблокированным действиям принимаете вы.',
  'auto.description': 'Текущая модель проверяет рискованные вызовы инструментов. Для проверки нужен дополнительный запрос к модели, а разрешать ли заблокированный вызов, решаете вы.',
  'auto.confirm.title': 'Использовать режим «Авто»?',
  'auto.confirm.description': 'Проверка может ошибочно разрешить или заблокировать вызов.',
  'auto.confirm.acknowledge': 'Я понимаю эти риски и хочу продолжить',
  'auto.confirm.enable': 'Использовать режим «Авто»',
} satisfies typeof accessEn

/** Portuguese dictionary, checked against the English keys. */
export const accessPt = {
  'mode': 'Modo de acesso, atual: {name}',
  'close': 'Fechar',
  'sandbox.read-only': 'Permite ler arquivos, mas não alterá-los.',
  'sandbox.workspace-write': 'Só é possível alterar arquivos no espaço de trabalho e nos diretórios temporários permitidos.',
  'sandbox.danger-full-access': 'Sem isolamento: permite ler e alterar qualquer arquivo deste computador.',
  'confirm.title': 'Ativar acesso total?',
  'withScope': '{scope} {detail}',
  'confirm.description': 'O acesso total reduz as etapas de confirmação e permite que o agente execute mais ações diretamente, incluindo operações confidenciais, alterações de arquivos ou comandos externos. Use-o apenas quando confiar na tarefa atual.',
  'confirm.acknowledge': 'Entendo os riscos e quero continuar',
  'confirm.cancel': 'Cancelar',
  'confirm.enable': 'Ativar acesso total',
  'auto.label': 'Auto',
  'auto.badge': '',
  'auto.workspaceDescription': 'Valem os mesmos limites para arquivos que no modo Gravação no espaço de trabalho. O modelo verifica primeiro as ações arriscadas (uma chamada extra ao modelo), e você decide o que fazer com as ações bloqueadas.',
  'auto.description': 'O modelo atual analisa as chamadas de ferramentas que apresentam risco. A análise acrescenta uma chamada ao modelo, e você decide se permite as chamadas bloqueadas.',
  'auto.confirm.title': 'Usar o modo Auto?',
  'auto.confirm.description': 'A análise pode permitir ou bloquear uma chamada por engano.',
  'auto.confirm.acknowledge': 'Entendo esses riscos e quero continuar',
  'auto.confirm.enable': 'Usar o modo Auto',
} satisfies typeof accessEn

/** Dictionaries registered by both current-session permission entrances. */
export const accessDictionaries = {
  zh: accessZh, en: accessEn, ja: accessJa, es: accessEs,
  fr: accessFr, de: accessDe, ru: accessRu, pt: accessPt,
}
