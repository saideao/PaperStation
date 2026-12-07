/** `approval` namespace dictionaries. */

/** Simplified Chinese dictionary and key-set source of truth. */
export const zh = {
  waiting: '等你确认',
  'detail.aria': '审批详情',
  reject: '拒绝',
  allow: '允许',
  allowOnce: '允许一次',
  allowAlways: '始终允许',
  stopTurn: '停止本轮',
  denyAndContinue: '拒绝但继续',
  'title.command': '{app} 想运行命令',
  'title.code': '{app} 想运行代码',
  'title.edit': '{app} 想修改文件',
  'title.other': '{app} 想执行一个操作',
} satisfies Record<string, string>

/** Approval dictionary key union. */
export type ApprovalKey = keyof typeof zh

/** English dictionary, checked against the Chinese key set. */
export const en = {
  waiting: 'Waiting for your approval',
  'detail.aria': 'Approval details',
  reject: 'Reject',
  allow: 'Allow',
  allowOnce: 'Allow once',
  allowAlways: 'Always allow',
  stopTurn: 'Stop this turn',
  denyAndContinue: 'Deny and continue',
  'title.command': '{app} wants to run a command',
  'title.code': '{app} wants to run code',
  'title.edit': '{app} wants to change files',
  'title.other': '{app} wants to perform an action',
} satisfies Record<ApprovalKey, string>

/** Japanese copy, checked against the English keys. */
export const ja = {
  waiting: '承認待ち',
  'detail.aria': '承認の詳細',
  'reject': '拒否',
  'allow': '許可',
  'allowOnce': '1 回だけ許可',
  'allowAlways': '常に許可',
  stopTurn: 'このターンを停止',
  denyAndContinue: '拒否して続行',
  'title.command': '{app} がコマンドを実行しようとしています',
  'title.code': '{app} がコードを実行しようとしています',
  'title.edit': '{app} がファイルを変更しようとしています',
  'title.other': '{app} が操作を実行しようとしています',
} satisfies Record<keyof typeof en, string>

/** Spanish dictionary, checked against the English keys. */
export const es = {
  waiting: 'Esperando tu aprobación',
  'detail.aria': 'Detalles de aprobación',
  reject: 'Rechazar',
  allow: 'Permitir',
  allowOnce: 'permitir una vez',
  allowAlways: 'Permitir siempre',
  stopTurn: 'Detener este turno',
  denyAndContinue: 'Rechazar y continuar',
  'title.command': '{app} quiere ejecutar un comando',
  'title.code': '{app} quiere ejecutar código',
  'title.edit': '{app} quiere modificar archivos',
  'title.other': '{app} quiere realizar una acción',
} satisfies Record<keyof typeof en, string>

/** French dictionary, checked against the English keys. */
export const fr = {
  waiting: 'En attente de votre approbation',
  'detail.aria': "Détails de l'approbation",
  reject: 'Rejeter',
  allow: 'Autoriser',
  allowOnce: 'Autoriser une fois',
  allowAlways: 'Toujours autoriser',
  stopTurn: 'Arrêter ce tour',
  denyAndContinue: 'Refuser et continuer',
  'title.command': '{app} veut exécuter une commande',
  'title.code': '{app} veut exécuter du code',
  'title.edit': '{app} veut modifier des fichiers',
  'title.other': '{app} veut effectuer une action',
} satisfies Record<keyof typeof en, string>

/** German dictionary, checked against the English keys. */
export const de = {
  waiting: 'Wartet auf deine Genehmigung',
  'detail.aria': 'Einzelheiten zur Genehmigung',
  reject: 'Ablehnen',
  allow: 'Erlauben',
  allowOnce: 'Einmal zulassen',
  allowAlways: 'Immer zulassen',
  stopTurn: 'Diese Runde stoppen',
  denyAndContinue: 'Ablehnen und fortfahren',
  'title.command': '{app} möchte einen Befehl ausführen',
  'title.code': '{app} möchte Code ausführen',
  'title.edit': '{app} möchte Dateien ändern',
  'title.other': '{app} möchte eine Aktion ausführen',
} satisfies Record<keyof typeof en, string>

/** Russian dictionary, checked against the English keys. */
export const ru = {
  waiting: 'Ожидает вашего одобрения',
  'detail.aria': 'Детали утверждения',
  reject: 'Отклонить',
  allow: 'Разрешить',
  allowOnce: 'Разрешить один раз',
  allowAlways: 'Всегда разрешать',
  stopTurn: 'Остановить этот ход',
  denyAndContinue: 'Отклонить и продолжить',
  'title.command': '{app} хочет выполнить команду',
  'title.code': '{app} хочет выполнить код',
  'title.edit': '{app} хочет изменить файлы',
  'title.other': '{app} хочет выполнить действие',
} satisfies Record<keyof typeof en, string>

/** Portuguese dictionary, checked against the English keys. */
export const pt = {
  waiting: 'Aguardando sua aprovação',
  'detail.aria': 'Detalhes de aprovação',
  reject: 'Rejeitar',
  allow: 'Permitir',
  allowOnce: 'Permitir uma vez',
  allowAlways: 'Sempre permitir',
  stopTurn: 'Parar esta rodada',
  denyAndContinue: 'Recusar e continuar',
  'title.command': '{app} quer executar um comando',
  'title.code': '{app} quer executar código',
  'title.edit': '{app} quer alterar arquivos',
  'title.other': '{app} quer realizar uma ação',
} satisfies Record<keyof typeof en, string>
