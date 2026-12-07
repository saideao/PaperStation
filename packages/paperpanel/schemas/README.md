---
description: "JSON Schema, generated types, and validators for PaperStation data and service contracts."
kind: "package-reference"
---

# packages/schemas（负责人：Cindy）

## Summary

全项目的公共语言。契约版本：`CONTRACTS_VERSION`（现在是 0.3.0）。

## Table of Contents

- [类型与校验](#package-content)
- [Dev Note](#dev-note)

<a id="package-content"></a>
## 类型与校验

| 目录 | 内容 |
|---|---|
| `schemas/` | JSON Schema（2020-12），**权威定义** |
| `src/generated/types.ts` | 由 Schema 生成的 TypeScript 类型，不手改 |
| `src/interfaces/app-api.ts` | **界面 ↔ 核心的接口 `window.paperpanel`（`PaperPanelApi`）**，说明见 docs/api/README.md 第 2 节 |
| `src/interfaces/` | 模块之间的接口：`Workspace`、`DocumentAdapter`、`Anchorer`、`LLMProvider`、`AgentRuntime`、`ToolProvider`、`Reviewer`、`Action`、`RevisionStore`、`AccountService`、`Entitlements`、`UsageMeter`、`PaymentProvider`、`PresetStore`、`JobQueue` |
| `src/validate.ts` | 校验函数（Node / main 进程 / core），大家都用这个，不要各自装 ajv |
| `src/browser.ts` | **renderer 用这个**：`@paperpanel/schemas/browser`，构建时预编译的校验（`src/generated/validators.ts`），不用 eval / new Function，CSP 不需要 unsafe-eval |
| `src/native-agents.ts` | 本机 Agent 消息类型。Host 用 `nativeCodexPermissionGroups` 提供 Codex 沙箱和审批选项，客户端测试用同一份目录检查中英文翻译。 |
| `examples/` | 每个契约一个合法例子，测试里校验 |

## 用法

浏览器 CSP 回归通过 `file:` URL 启动独立 Node 进程，兼容 Windows 盘符和中文路径。
生成器的临时检出在 Windows 使用目录 junction 链接依赖，不要求提升系统 symlink 权限；
测试仍实际运行生成器并逐字核对产物。Node 入口的反向 CSP 用例核对代码生成被禁用的错误，
不会把错误的导入路径当成安全验证成功。

```ts
import type { Issue, Anchor, LLMProvider } from '@paperpanel/schemas';
import { validate, assertValid, validateRef } from '@paperpanel/schemas';

const r = validate('review', modelOutput);         // { ok, errors: ["/issues/0/quote: ..."] }
assertValid('issue', data);                          // 不合格就抛 ContractValidationError；通过后 data 的类型就是 Issue
validateRef('session.schema.json#/$defs/AutoLoopConfig', cfg);  // 校验子定义
validateSchema(req.responseSchema, json);        // 任意 JSON Schema（如 LLMRequest.responseSchema），可以 $ref 契约
```

renderer（和以后的网页版）用浏览器入口，接口相同：

```ts
import { validate, assertValid, validateRef, type Anchor } from '@paperpanel/schemas/browser';
validate('anchor', x);
validateRef('session.schema.json#/$defs/AutoLoopConfig', cfg);   // 只支持预编译过的子定义
```

浏览器入口没有 `validateSchema`（任意 schema 要在运行时编译，必须用 eval）；需要的话在 core 里校验。两个入口用同一份 Schema、同一组 ajv 选项、同一份 date-time 格式和不变量检查，测试逐条比对结果一致。

契约名：`issue`、`anchor`、`patch`、`review`、`reviewPreset`、`revision`、`session`、`usageRecord`、`job`、`entitlements`、`project`、`settings`。另有子定义 `common.schema.json#/$defs/AppError`（跨边界的错误），以及 `catalog.schema.json` 里的 `ModelOption`、`PresetSummary`、`Balance`（界面可选的模型、预设和余额），都用 `validateRef` 校验。

## 几条要点

- **坐标**：未旋转页面的 PDF 用户空间原值，单位 pt，y 向上，不考虑 /Rotate，也不平移到 MediaBox / CropBox 的角上；page 从 1 开始；quad 8 个数，顺序左上、右上、左下、右下（和 QuadPoints 一致）；跨行每行一个 quad。阅读器用 pdf.js viewport 换算（它会处理旋转、缩放和框的偏移）。
- **源文件位置**：`SourceLocation` = `text`（LaTeX：文件 + UTF-16 偏移，半开区间；只知道行时 `precision: "line"`）或 `docx`（段落 + 段内偏移，暂定）。
- **意见用引文锚定**：`Issue.quote` 是权威，`Anchor` 是可重算的缓存。一条意见可以有多处 `proposed_edits`，每处有自己的原文。`Anchor.ambiguous` 表示同一句出现多处、定不下是哪一处；`matched_text` 是实际匹配到的原文；找不到时 `unlocated_reason` 说原因。
- **生成补丁时 `before` 取源文件里的真实文字**（按 Anchor 的 `source`，precision 为 char），不能用模型的引文。SyncTeX 给的行（precision 为 line）只是提示。
- **补丁**：`Patch.target` 是 `SourceLocation`；只有 PDF 的项目用 `PdfTarget`（`{kind: "pdf", regions}`），这时"应用"表示收进修改清单和批注导出，不改文件，但照样生成 Revision，撤销和历史走同一套。`before` 必须和基础版本里那段文字一致才能应用。`revision_id` 是补丁产生的版本，`base_revision_id` 是它改的版本。
- **修订历史支持分支**；会话类型（`Session.type`）是数据，全自动对改的轮次、反驳、裁决都有位置。
- **交叉审稿的匿名**：交给 AC 的一律是 `anonymizeReview(review, reviewerAlias(i))` 的结果（`AnonymizedReview`），不是完整的 Review。`Reviewer` 接口的 `reviewsToMerge` 也只收这个类型，provider、model、preset 带不进去。
- **会话配置**：内置类型（single_review / cross_review / auto_loop）的 config 必须符合对应定义，校验会查；其它类型的 config 不限。
- **意见的"已处理"**：`Issue.handled`（可选，缺省为 false），和 `status` 是两件事：status 是采纳 / 不采纳和补丁是否应用，handled 是用户处理完没有。勾选只写 handled，绝不写成 applied / dismissed；`handled_at` 只能和 `handled: true` 一起出现。
- **用量**：`input_tokens` 是输入总数（含缓存读和缓存写，分开报的供应商要加起来）；`cached_input_tokens` 只指缓存读，`cache_creation_input_tokens` 只指缓存写，两者都是 input_tokens 的一部分。`usage_reported: true` 时必须有 input_tokens 和 output_tokens；没拿到就写 `usage_reported: false`，缺失不当作 0；自己估的数要写 `estimated: true`（这时 usage_reported 必须是 false）。
- 除 JSON Schema 外还校验：源文件范围的 start ≤ end、line_start ≤ line_end。

## 改契约

先在任务讨论串里 @Cindy（见 CONTRIBUTING.md 第 5 节）。改了 `schemas/` 之后跑 `npm run generate -w packages/schemas`，同时重新生成类型和浏览器用的预编译校验；任何一个过期测试都会失败。

## 导入外部审稿意见（P15-01）

导入配置的可选 `round` 保存作者选择的轮次。魔法对改的批次选择器用它显示轮次，旧批次缺省时只显示名称和版本。

新增契约名 `importedIssue`、`importedReview`、`importDraft`；两端 `validateRef` 同时支持 `session.schema.json#/$defs/ImportReviewConfig` 、`import-draft.schema.json#/$defs/ImportSummary` 和 `imported-review.schema.json#/$defs/ImportedReviewSummary`。示例见 `examples/imported-*.json`、`examples/import-draft.json`。

`PaperPanelImportApi` 在 `src/interfaces/import-api.ts` 独立导出，尚未接入 preload。既有 Review、Issue、PaperPanelApi、listIssues/updateIssue、匿名化函数不变。新增的 `import_reviews` 权益免费版可用，实际权益实现留给 P15-35。

- `original_text` 只接受导入原文上的 exact 匹配，先用 `index.toSource(start, end)` 将匹配的归一化位置转为原输入的 UTF-16 半开区间，再按此截取原文并保存 original_range，保留空白；纠正一次仍失败则整段保留为 whole_paragraph。手动编辑必须与指定原文截取逐字相等。
- `quotes` 是论文引文，可多处，允许 exact/fuzzy。global 的 quotes=[]、无 anchor_status、无锚点；local 未定位仍保存；空引文只允许 unlocated，非空引文才允许 pending（换修订版后的重新定位）、exact、fuzzy、unlocated。`Anchor.quote_index` 指向从 0 开始的主引文索引，不能和 edit_id 同时存在。多处引文的汇总规则见 ADR 0013。
- `ImportSummary` 支持无草稿的拆分失败恢复；`ImportDraft` 包含只读原文与可编辑分组。只在 committed 时发布 session_id。第一次确认存原文和拆分，第二次确认定位和建议成功才原子入库；取消/失败及放弃保留已发生的用量。
- 单对象内部约束由共享 invariants 校验；原文切片/散列、父 ID、修订和 quote_index 边界由 P15-35 验证。Schema 合法不等于原话已核实。

完整流程、计费边界和取消/失败保留规则见 [ADR 0013](../../docs/adr/0013-imported-reviews.md) 和 [接口说明](../../docs/api/README.md#4-第-15-阶段独立导入接口)。

`listImportedReviews({projectId, revisionId, sessionId?})` 返回 `ImportedReviewSummary[]`，包含人类审稿人身份、会场、决定和意见数，不带 imported_issues。`listImportRevisions({projectId})` 返回现有 `Revision[]`，只列存在、可读、有文字层的合法 PDF 修订；文件可用性由服务检查。两者不计费，前者在 discardImport 后仍可读。例子见 `examples/imported-review-summary.json`、`examples/import-revisions.json`。
## P15-20 的导入定位接口

`interfaces/anchoring.ts` 新增独立的 `ImportAnchorer` 和临时的 `ImportHint` TS 类型，
由 `PdfAnchorer` 实现；原 `Anchorer` 不变，没有新增持久化 JSON Schema。
`importHints` 返回结构化范围，由 review 模块组装提示词；`locateImportedIssues` 保留
`quotes[]` 与互斥的 `quote_index`/`edit_id`，不为 global 生成锚点。

`ImportHint.ranges` 的页码是从 1 开始的 PDF 文件页序，定位模块负责把审稿人写的印刷页码
换算成文件页序。行号区间是印刷稿件行号，首尾均含。`ranges=[]` 是无法解析，实验计为
未通过而非无须核对；多个范围和推测位置通过 `uncertain` 明示。结构表与字符偏移留在定位模块内部。

### 导入核心流程接口（P15-30）

`src/interfaces/review.ts` 的独立 `ImportPipeline` 有 `parse` 和 `analyze`，不修改既有 `Reviewer` 或 `ReviewPipeline`。parse 输入原文、id/project_id/config/created_at，返回已有 `ImportDraft`。analyze 显式指定固定 revisionId、预留 sessionId，以及按人类审稿人 ID 索引的预留 reviewIds；提交版文字和结构化 ImportHint 由服务提供，返回已有 ImportedReview[]/Anchor[] 及被删除修改的原因。ImportHint 的范围使用 PDF 文件页序，空 ranges 保留“无法解析”的含义，不表示免于核对。

运行上下文注入 Provider 工厂、meter、AbortSignal 和可选的原始尝试录制回调；每次传输尝试必须使用本次传入的 meter。分析定位回调绑定固定 workspace/revision，不存储。成功返回前检查取消；失败/取消不返回部分结果，已发生用量照常保留。服务仍负责跨对象验证、job 状态、草稿恢复和原子提交。审稿人身份、原文和来源不可被定位回调修改，只有定位汇总及引文上下文可以补充。公共 ReviewPreset 和 ImportReviewConfig 的字段不变，内部阶段预设见 ADR 0016。


P15-35 追加 `PaperPanelImportApi.listImportedAnchors(RevisionRef & {sessionId?})`，返回独立导入锚点；旧 `PaperPanelApi.listAnchors` 不返回它们。该新增接口由 Cindy 在 task #66 授权，理由见 ADR 0017。
ImportPipeline 新增纯 planAnalysis(draft)，返回 ImportAnalysisBatch[]（reviewerId、issueIds），每批至多十条且不混审稿人，服务估价与执行必须用同一计划。IMPORT_ANALYSIS_BUDGET 从 schemas 运行时导出，每条 typical/max 输出预算 300/2000 token，均未校准。ImportAttempt.stage 只新增 analyze，旧 parse/quote/suggest 保留。未修改持久化 JSON Schema。

`PaperPanelApi.getProjectUsageStatus(ProjectRef)` 是只读的项目用量核对状态，返回 `{status: 'unchecked' | 'ok' | 'needs_attention'}`，不含账本内容。需处理时付费任务返回新增错误码 `usage_needs_attention`，不限制既有数据读取/编辑（task #105，Cindy 批准）。

## 导入引文的手动位置修正（契约，尚未接线）

`PaperPanelImportLocationApi` 独立导出四个新增方法：批量 `listImportedQuoteLocations`、按需 `listImportedQuoteCandidates`、`correctImportedQuoteLocation`、分页 `listImportedQuoteCorrections`。目标绑定项目/固定修订/会话/意见/quoteIndex；不修改已有接口签名，服务实现后再组合到 desktop API。

新增 `importedQuoteLocation` 根契约和 `import-quote-location.schema.json` 中的 `ImportedQuoteCandidateSnapshot`、`ImportedQuoteCorrectionRequest`、`ImportedQuoteCorrection` 子定义，两端校验一致。候选最多五个，只有原自动歧义/近似引文需要查询。原锚点不可变，有效定位带 automatic/user_rejected/candidate_selected 原因；否决、候选选择及逐层撤销写追加审计，使用 requestId 幂等和 expectedVersion 并发校验。存储实施后旧查询投影有效结果。

定位侧新增独立注入的 `ImportCandidateAnchorer.enumerateImportedQuoteCandidates`，返回真实匹配的原文区间/Anchor 和截断标志；服务负责候选 id、PDF/输入散列和快照持久化。所有操作免费，无模型调用，不受用量待处理拦截；完整恢复、撤销和失效规则见 [ADR 0020](../../docs/adr/0020-import-quote-location-corrections.md)。

运行时常量 `IMPORT_PRESET_IDS = {parse: 'builtin.import.parse', analyze: 'builtin.import.analyze'}` 在主入口和 `/browser` 入口均可用，和预算常量定义在 `interfaces/review.ts`。renderer 必须用 `/browser`，不引入 Node 校验器；它只提供稳定 ID，不改变 `listPresets` 的普通审稿预设列表。

### P2-01 源工程与个人标注

契约集合版本 0.2.0：新增 source-document/source-render/render-artifact/user-annotation Schema，生成 TS 和 CSP-safe browser 校验器。独立 `PaperPanelDocumentApi`、`RevisionDocumentAdapter`、`RevisionRenderRunner`、`PaperPanelUserAnnotationApi` 供后续实现；不把空实现加入旧接口。Word 位置新增可选 precision（旧数据缺失表示未知，新写入明确 paragraph/char）。候选归属、产物同修订同尝试与时间等跨字段规则由 Node/browser 共用校验。

[API 细则](../../docs/api/source-documents.md) 和 [ADR 0023](../../docs/adr/0023-source-render-annotations.md) 写明源文本偏移、渲染配对、标注后端核验与降级规则：标注列出/删除免费，新建/修改需要 pdf_annotate；PDF 字节在后端每次重新校验权益。示例与 source-document.test.ts 包含配对失败、非法选区、旧 Word 兼容及两入口一致性回归。


Word 源位置可带可选 `display: { paragraphStart, section? }`：由后端生成可读标签，旧记录缺省兼容；段落序号仍按 part 内全部 `w:p` 计数，不能拿展示文字代替身份。运行时 Node/browser 两端使用同一份结构校验。

导入候选的 `ImportedQuoteCandidateMatch.display` 是可选的展示证据：`page` 为首个匹配的文件页码，`section` 不确定时省略，`text` 来自固定 PDF 原始文字层，`ranges` 是其中非空、有序且不切断代理对的 UTF-16 半开范围；两端截断用布尔值表达，省略号不进入原文。旧快照缺少该字段仍合法；候选版本升级后由服务按需重新计算。Node/browser 均验证范围与页码归属。


个人标注仅在新建／更新请求限制 note 最长 4000 个 Unicode 字符；已存 UserAnnotation 保持兼容。

`SourceRenderResult` 成功分支可选 `warnings`，当前仅 `text_layer_suspect`：`details` 包含正文可见文字段落的 `matched/total`，覆盖低于 50%；可选 `fonts` 只能放实际用到且确认缺失的中文字体名。旧结果不含此字段仍有效。统计分母不含空段、纯公式/域代码、页眉页脚；段落编号仍计所有 `w:p`。匹配采用既有精确或连续模糊 ≥0.85 规则。Node/browser 同步验证分子分母与警告阈值，不改成功修订不可变或 retryRender 语义。见 ADR 0023。

## P25-01 导师批注契约

新增 advisor-import Schema、确定性 provenance、来源条目证据和独立 PaperPanelAdvisorImportApi；旧粘贴导入继续使用原模型配置。listImports 的 ImportListSummary 包含两个分支。Node/browser 均校验来源关联、固定描述、插入间隙和便签几何字段；生成类型和浏览器校验器随 Schema 一起更新。详见 docs/api/advisor-import.md、ADR 0024；本增量不实现提取或收费服务。
## P2-60 修订导航与同源重转契约

新增 RevisionSummary 及列表／切换／重新转换请求与返回类型，独立 PaperPanelRevisionApi / PaperPanelSourceReconversionApi 尚未接 IPC。Revision 的 origin/reconverted_from 为可选附加字段，旧 JSON 不重写；Node/browser 同样检查父子、返回选中修订、源状态和空的新内容计数。通用列表包含未渲染／失败状态，listImportRevisions 仍只返回原来可导入的 PDF 目标。20 次重转限额、2 倍源树剩余空间、独立暂存复制和同修订配对等服务约束见 [ADR 0025](../../docs/adr/0025-source-reconversion.md)，后续实现 PR 验证。本次契约版本为 0.4.0。

0.4.1：成功编译的 `RenderWarning` 增加 `synctex_unavailable`，details.reason 固定为 `non_ascii_main_windows`；warnings 上限由 1 调整为 2。旧的无警告结果及文字层警告保持兼容。该项提示定位方式退回文字匹配，不表示编译失败；不含文件路径。

0.4.2：Anchor 与 UserAnnotation 增加可选 source_method（synctex_alignment / source_alignment / docx_alignment），只有 source 存在时允许出现；旧记录缺省不推断。RevisionSummary.warnings 同步为最多两条，两处 warnings 均禁止重复 code。Node 与浏览器校验共用不变量。

0.4.2 同时要求方法与位置种类一致：docx_alignment 只能配 docx，synctex_alignment 与 source_alignment 只能配 text。

0.4.3：AdvisorImportSummary.origin 增加可选 displayName。只允许安全的 NFC basename，长度 1–255 个 Unicode 码点；不放宽 evidence、ImportedReview.origin 或请求形状。旧记录保持兼容，Node/browser 回归覆盖非 BMP 字符、控制字符、路径和规范化。

0.4.4：AdvisorImportEvidence 增加可选 `docxOriginalView: {paragraphs, sha256, mergedParagraphs}`，只有 Word 证据可以带，PDF 证据带了算不变量错误（Node/browser 共用）。原文视图含删除文字、不含插入文字；段落标记被导师插入（w:pPr/w:rPr 下的 w:ins 或 w:moveTo）的段落并进下一段，删除的段落照算。`mergedParagraphs` 是这些被并掉段落的原始 w:p 序号，严格升序、非负，可为空数组；**原始 w:p 总数 = paragraphs + mergedParagraphs 的长度**，每个元素都小于原始总数减 1（最后一段没有下一段可并，此时提取器不带这个字段）。`sha256` 是原文视图逐段文字（不做额外规范化）组成的数组经 `JSON.stringify`（无空白）后 UTF-8 字节的 SHA-256。服务对当前修订的 DOCX 用同一个遍历算出相同指纹时，才把 `docx_ranges` 的原始段落号换算成原文视图段落号（原始号减去 mergedParagraphs 中小于它的个数）直接映射；否则、旧证据缺这个字段、或当前 DOCX 自带修订痕迹时，退回文字对齐。不需要数据库迁移。

0.4.5：`AdvisorAnnotationLocation` 增加第三种形态 `AdvisorDocxPointAnnotation`：`status=located`、`revisionId`、`method=docx_point`、必填 `source`（docx，precision=char，start=end），`pdf` 可选（最多一个区域，只在前后文按插入间隙规则全文唯一时填）。它表示没有引文的 Word 批注（点批注，或只挂在导师插入文字上的批注）在当前修订 DOCX 里的零宽位置，直接来自同底稿证明后的导师文档，不由几何推出。不变量：docx_point 只能出现在 docx_comment 上；page_fingerprint 只能出现在 pdf_annotation 上；docx_comment 的 unlocated 形态只能是 reason=not_found；quotes 仍为空、anchor_status 仍为 unlocated。另外，带 `docxOriginalView` 的证据要求每个 `docx_ranges` 的段落号小于原始 w:p 总数（paragraphs + mergedParagraphs 的长度）。旧记录兼容，Node/browser 共用不变量。

## 0.5.42 意见板上 Word 意见的位置（扫尾 A）

Word 项目在 `docx` 模式下，意见板的位置行要写「第 3.1 节 · 第 2 段」，引文不止一处时写「n 处 · 选一处查看」并列出各处。`PaperPanelWordViewApi` 加两个只读方法，都不调模型、不扣点，只对 Word 工程的 `docx` 模式有效（否则 `unsupported_document`），版本的 .docx 先核清单散列，读完再核一次：

- `listIssuePlaces({projectId, revisionId})` → `IssuePlaces`。**免费**，按版本一次取全板。每条主锚点在这一版 .docx 上的意见最多一项：定位到的给自己的 `range`（`DocxRange`，段落内字符位置）和 `place`；`ambiguous` 的给 `total`（按定位器同一套匹配数出的全部处数，含移动过的段落，数到 1000 为止，到顶时 `totalAtLeast`）和 `moved`（其中在移动段落里的处数）。没找到等其它情况不出现。等 Word 迁移跑完才回答。只有结构化字段和计数，**不含正文**。
- `listIssueQuoteOccurrences({projectId, revisionId, issueId})`（`IssueQuoteRef`）→ `IssueQuoteOccurrences | null`。先查 `pdf_annotate`。只在这条意见这一版的主锚点是 `unlocated`/`ambiguous` 时给出，读完后连同 .docx 散列再核一次，不符就 `null`。列移动段落以外的前 20 处（文档顺序，`range` + `place`），`total`、`totalAtLeast`、`moved` 同上。只用来查看，选哪一处都不改意见的位置。
- `WordPlace`（`section` 确定的节号 / `title` 没有确定节号时的标题 / `paragraph` 节内第几个非空段，从 1 数 / `heading` 标题行本身 / `after` 空段落，在第 `paragraph` 段之后）只是结构化字段，界面用自己的语言拼成一句；只做显示，不存，不当位置。算法是 core 的 `wordPlace`（`@paperpanel/core/word-place`），界面的「导师批注」「我的标注」位置行用的是同一个函数。
- 两个方法都从 Word 读取 worker 已校验的输出（段落文字、#367 的段内空缺 `gaps`、移动段落、标题）用定位器自己的 `docxOccurrences` / `docxCandidates` 算，和唯一定位器的结论一致，不新增 worker 操作。

## 0.5.47 Word 工具栏的更多文字格式

负责人加的范围（链接这一版不做）。只放宽，不需要数据库迁移：

- `WordRunFormat`（片段的 `set`）加：`strike`（删除线，`true` / `false` 显式关 / `null` 去掉）、`font`（西文字体，写到 `w:rFonts` 的 ascii 和 hAnsi）、`fontEastAsia`（中文字体，写到 eastAsia）、`size`（半磅整数 2–3276，写 `w:sz` 和 `w:szCs`）、`color`（6 位大写十六进制或 `auto`）、`highlight`（Word 的高亮色名）。每项 `null` 去掉直接格式。字体名 1–64 个字符，不含控制字符、引号和 `<>&`。写字体时把同一位置的主题字体属性一并去掉，否则主题会盖掉它。
- 这些格式都不改读取器读出的文字、缺口和偏移，所以不移动任何位置（写回每项一条测试对照）。
- 链接不在 `set` 里：已有的 `w:hyperlink` 链接里面的字照常能改，在链接中间拆段时关掉再重开同一个链接；HYPERLINK 域式链接算域，整体保留（`atomDelete`）。
- `WordDocument` 加可选 `fonts`：文档 word/fontTable.xml 里的字体名（按原顺序、去重，最多 1000 个），给字体下拉用。

## 0.5.46 碰到导师批注标记的拒绝原因

`unsupported_structure` 的 `blocked_by` 加一个值 `comment`：要删的文字、要删或要被并掉的段里有导师批注的开始、结束或引用标记（批注会落到别的文字上），整份拒绝，草稿保留。之前这种情况回的是 `unsupported_content`，界面会说成"特殊内容"。只放宽枚举，不需要数据库迁移。界面用 `word.edit.commentMarker`。标记跟着片段走（不再拒绝）排在 v2.1。

## 0.5.45 Word 段落上的编辑限制（ADR 0033 §5）

`WordParagraph`（`getWordDocument` 的段落）加几个可选字段，来自服务端核对编辑时用的同一次读取，编辑器照它拦，和服务端的拒绝一致。只是接口类型，没有 JSON Schema，不需要数据库迁移：

- `style`：这一段的段落样式 id；
- `readOnly`：`table`（表格里的文字，v3）或 `object`（行间公式、浮动图片和形状、文本框、嵌入对象所在的段，或文本框里的段），什么都不能改；
- `fixed`：`list`（段落自己带编号的列表段；靠样式编号的标题不算）或 `object`（域没有结尾），能改文字和格式，不能拆、并、删；
- `sectionBreak`：这一段结束一节，能拆，不能并、不能删；
- `tracked`：段里有导师修订或格式修订，不能拆、并、删。

`atoms` / `fields`（0.5.44）现在有值了：复杂域从开始到结束算一个整体（嵌套的算在外层里），简单域按它的结果文字；只有空格、读成空串的段不带。`WordDocument.styles` 也有值了。

## 0.5.44 Word 完整编辑 v2（ADR 0033）

设计见 [ADR 0033](../../docs/adr/0033-word-edit-v2.md)。只新增和放宽，旧请求、旧草稿、旧记录照样合法，不需要数据库迁移（映射存在修订的 JSON 里，草稿是工程里的一个文件）。

- **`WordEdit`**（`common.schema.json`）：编辑后的整份文档，一份编号。`paragraphs` 的每项是旧段号 `n`（原样保留）、`WordEditKeptParagraph`（`from` + `text` + `pieces` + 可选 `style`）或 `WordEditNewParagraph`（`propsFrom` + `style` + `text` + `pieces`）。片段 `WordEditPiece` 是旧文字 `{paragraph, start, end, set?}`、整体 `{paragraph, atom}` 或新打的字 `{typed, set?}`。`set`（`WordRunFormat`）是 b / i / u / script 的目标值，`null` 去掉直接格式。
- **用在哪**：`saveUserEdit` 的 Word 文件多一种 `SaveUserEditWordEditFile {file, baseSha256, edit}`；`saveWordDraft` 多一种 `SaveWordDraftEditRequest {…, edit}`，`getWordDraft` 返回 `WordEditDraft`（`edit`）或第一版的 `WordParagraphsDraft`（`changes`）。`saveUserEdit` 收到 `edit` 先回 `unsupported_document`，等写回和位置跟随都合进来再接受（ADR 0033 §12）。
- **不需要文档就能查的**（`wordEditShapeErrors`，Node 和浏览器共用，草稿也查）：旧段号存在；所有旧内容按文档顺序不重复、不倒退（数字项占整段）；文字片段 `start < end`；同一旧段的整体编号递增；`from` 严格递增、每个旧段最多一次，并且就是"最前面留下的字"所在的那一段（合并取较早的；一个字都没留下的旧段，`from` 只能写在没有它的片段的段上）；新段不能含任何旧段最前面留下的字；只有打的字的段，`text` 等于它们拼起来。需要底稿的（片段文字、整体和文字的先后、域不被切开、样式 id、写后重读）由服务端查，对不上是 `map_mismatch`。
- **拒绝原因**：`user_edit_refused` 加 `map_mismatch` 和 `unsupported_structure`（带 `blocked_by`: `table` / `list` / `object` / `section_break`），都是 `invalid_input`，必须带 `file_index` 和 `paragraph`（编辑后的段号）；`blocked_by` 只配 `unsupported_structure`。草稿超限的 `of` 多一个 `pieces`（20 万）。
- **存下来的**：`Revision.word_map`（`WordParagraphMap`：同样的片段，打的字只存长度，不存文字和格式），只有改了段落结构的 `user_edit` 修订有；`RevisionSummary.word_structure: true` 标出这种版本（改动一起撤销，不给单条撤销）。`SaveUserEditResult.patchIds` 和 `user_edited` 的 `patch_ids` 可以为空，这时 `details.word {paragraphs_added, paragraphs_removed, format_changes, style_changes}` 必须有改动，`change_count` = 补丁数 + 这四项之和。
- **读取**：`WordParagraph` 加可选 `atoms`（整体的偏移）和 `fields`（域结果文字的区间）；`WordDocument` 加可选 `styles: WordStyle[]`（`{id, name, type, qFormat?, hidden?, next?, default?}`，服务端读 styles.xml）。读取端接上之前这几项缺省。

## 0.5.43 删除 LibreOffice 那条路（W5）

Word 一律在 .docx 上读、定位和编辑，不再渲染，所以：

- `ToolchainStatus` 去掉 `soffice`（必填字段，公开接口，渲染进程同步改）；工具链现在只检测 LaTeX 那三项。
- `SourceRenderPlan` 去掉 `kind: 'docx'`（`engine: 'soffice'`）那一支：不会再有 Word 的渲染计划。
- `AppInfo` 去掉必填的 `wordMode`：不再有"Word 走 PDF 还是走 docx"的开关。
- **保留为只读兼容**：`RevisionRenderArtifact` 和 `SourceRenderResult` 里 `kind: 'docx'` 的旧记录、`RenderWarning.text_layer_suspect`，旧工程里的记录照样合法。不需要数据库迁移。
- 旧 Word 工程里只有 PDF 位置（`pdf` 区域、没有 .docx `source`）的锚点，读出来按"没找到"显示，不用旧 PDF 坐标显示或跳转，存下来的记录不改；首次打开时迁移（存储迁移 15）再决定重新定位还是清掉。

## 0.5.41 助手的导出卡片带文件名（扫尾 E）

`AssistantActionResult` 加可选 `export_file_name`：导出完成后文件的显示名，和顶栏菜单导出成功时的 `ModificationExportSaved.fileName` 是同一个字符串（不是路径，同样的字符限制和 255 长度）。只能和 `export_id` 一起出现；其他种类的卡片不能带第二个键。旧卡片没有它，界面只写"已导出"，不写文件名。只放宽，旧数据照样合法，不需要数据库迁移。界面用它写"已导出到 {文件名}"，点文件名在访达里显示（和顶栏菜单一样，走 `revealExport`）。

## 0.5.40 计划步骤做不了、计划事件

P35-80 服务随附的小改动，只是追加：
- `AssistantActionProposal.unavailable: {cause}`：计划里的某一步在估价时发现在当前版本上做不了（引用没定位上、意见不见了、没东西可导出等）。只能出现在带 `plan_id`、`status: pending`、没有估价的卡上；这张卡确认不了，用户"跳过这一步"走 decline。`cause` 沿用修改入口 `target_unavailable` 的原因，另加 `origin_only`、`issue_unavailable`、`nothing_to_export`；`relocating`（还在核对中）不算做不了（Zoe）。不是永久的：之后重新估价会再判一次。
- `proposal_update` 事件的 `proposalKind` 加 `plan`，计划的状态变了用它通知界面。

## 0.5.39 Word 编辑器草稿（W3 的收尾）

Word 编辑界面的草稿存取。只新增，旧请求照样合法，不需要数据库迁移（草稿是工程里的一个文件）。方法放在 `PaperPanelWordViewApi`（`interfaces/source-document.ts`），和 LaTeX 草稿同一套边界：

- **`saveWordDraft(SaveWordDraftRequest) → WordDraftState`**：自动保存，替换整份草稿（不合并）。请求：`projectId`、`baseRevisionId`（编辑器打开的那一版）、`file`（那一版清单里的 .docx，相对 `source/<版本>/`，和 `saveUserEdit` 的 `file` 一样）、`baseSha256`、`paragraphCount`（编辑器打开时底稿的段落数，1–200000）、`changes`（只放和底稿不同的段落 `{index, text}`，`index` 按升序、都小于 `paragraphCount`，至少一条；一条没改就调 `discardWordDraft`）。移动段改不了，界面不会把它放进 `changes`（服务端不核对，保存时 `saveUserEdit` 照样按 `moved_paragraph` 拒绝）。
- **`getWordDraft(ProjectRef) → WordDraft | null`**：`WordDraft` 是 `WordDraftState` 加 `changes`。没有草稿、不是 Word 工程、或草稿的底稿版本或 .docx 已经对不上（散列变了、版本没了）时是 `null`，对不上的文件顺手删掉。
- **`discardWordDraft(ProjectRef) → null`**：只在用户确认“放弃改动”后调；幂等。
- **不变量**：
  - 一个工程一份草稿，一份草稿只属于一个底稿版本。另一个底稿版本已有草稿时存草稿报 `conflict`（先保存或放弃那一份）；
  - **不挪动、不搜索**（Zoe）：`baseMoved` 只是一个标记，意思是“当前版本不是草稿的底稿”。服务端从不把段号搬到别的版本，也从不按文字找段落，更不会自己把草稿存成新版本。界面只在“打开的就是同一底稿（`baseRevisionId` 和 `baseSha256` 一致）并且段落数恰好是 `paragraphCount`”时才套用 `changes`，否则不套用；
  - `saveUserEdit` 成功后服务端自己删掉同一底稿的草稿，界面不用另调；被拒时草稿原样保留；
  - 草稿只有用户的正文：导出、修改记录、助手、修改 agent 都读不到，也不发给任何模型、不写日志。
- **大小**（Susan）：先量后写。所有 `text` 的 UTF-16 长度合计超过 `saveUserEdit` 的单文件上限（200 万），或 `paragraphCount` 超过 200000，整份拒绝，`invalid_input`，`details {reason: 'word_draft_too_large', of: 'chars' | 'paragraphs', limit}`，不截断，也不写任何东西；编辑器里的改动还在，界面提示用户先存为新版本。其它不合格（段号乱序、超范围、文字里有空字符或孤立代理项、文件或散列对不上、多余字段）是普通的 `invalid_input`。
- **权益**：存草稿和 `saveUserEdit` 同一道关（`requireUserEditFeature`，目前所有套餐放行），读和丢弃不查。只在 Word 直接读 .docx 的模式（`wordMode: docx`）下开放，否则 `unsupported_document`。
- 错误码、拒绝原因和 0.5.36 的保存拒绝不混用：存草稿失败不会出现 `user_edit_refused`。

## 0.5.38 Word 导入引文在 docx 上手动改位置（docx 模式）

`wordMode = 'docx'` 时，Word 工程里导入意见的引文直接在这一版的 .docx 上手动改位置，不读 PDF。PDF 那条路不变。只放宽，旧记录照样合法，不需要数据库迁移（快照和位置都存成 JSON）。

- **哪些能改**：只有原始自动锚点是 `unlocated` 且 `unlocated_reason: 'ambiguous'`（定位器找到多处）的引文。只出现一处或找不到的，返回 `not_needed`，候选为空（Zoe）。
- **候选**：`ImportedQuoteCandidateSnapshot` 加第三种形态 `ReadyImportedQuoteDocxCandidates`：
  - 以导入那一版 .docx 的 SHA-256 `docxSha256` 为键，不带 `pdfSha256`；
  - 每个候选的锚点 `ImportedQuoteDocxCandidateAnchor` 是 `exact`、`char` 精度的 docx `source`、`matched_text`，不带 `pdf`、`ambiguous`、`source_method`；
  - `textRanges` 只有一段，就是那一段里的原文区间；`display`（`ImportedQuoteDocxCandidateDisplay`）是前后各约 20 个码点的上下文加命中区间，不带页码和节，位置标签由界面按段落序号算；
  - 候选按文档顺序，最多 20 个；`total` 是真实总数，数到 1000 停，这时带 `totalAtLeast: true`（Zoe）；`truncated` 当且仅当 `total` 大于列出的个数。移动段落里的出现不算候选。
  - 候选由 Word worker 列出（和唯一定位器同一套归一化，不跨段落和硬边界），主进程逐项对独立读取核对：段落存在、不是移动段、区间在段内、原文归一化后等于引文；对不上就是可重试的 worker 故障，不当成"没有候选"（Susan）。
- **选定**：`select_candidate` 只收快照里的候选 id，核对快照的 `docxSha256` 等于这一版当前的 .docx，再把服务端算好的 `source` 写成锚点：`exact`、`char` 的 docx `source`，`source_method` 为新值 **`user_selected`**。位置状态带 `docxSha256`，不带 `pdfSha256`（两者不能同时出现）。撤销和"标成找不到"在 docx 模式下只核 `docxSha256`，从不读 PDF。
- **`user_selected`**（锚点 `source_method` 新值，Cindy）：用户从候选里选定的位置。和个人标注的 `docx_selection` 一样，任何地方都不再按文字重新找它（这一版、跨版本沿用、迁移）：后续版本只按位置沿用，补丁碰到算 `patch_modified`，没碰到且原文逐字相同就保留并带着这个值，其余 `not_found`。只有 `select_candidate` 第一次写它；跨版本沿用只能从带它的父锚点保留，不能新增；导入和迁移都不会产生它（Susan）。
- **有意免费**：列候选、选定、撤销、标成找不到都只改已导入意见里的位置，不调模型、不花点，和 PDF 形态一样不查权益（Susan 99a83f3b）。
- 不变量（Node 和浏览器共用）：`user_selected` 只能是 `exact`、`char` 精度的 docx 位置、不带 `pdf`；位置状态里出现它，`resolution` 必须是 `candidate_selected` 且带 `docxSha256`；自动锚点（`originalAnchor`）不能是它；docx 候选的区间必须等于它的 `source` 区间；docx 快照的顺序、`total`、`truncated`、`totalAtLeast` 按上面的规则核对；审计里有位置的状态必须带 `pdfSha256` 或 `docxSha256`。

## 0.5.37 旧 Word 工程迁移的一次性提示（W5）

旧 Word 工程在 `docx` 模式下打开时，会把 PDF 那条路上存的位置换成 docx 上的位置（task #356）。迁移后第一次打开，阅读视图顶部给一条可以关掉的提示（Max，`word.migrated.notice`），数字从这里取，界面不自己数：

- `PaperPanelWordViewApi.getWordMigrationNotice(ProjectRef) → WordMigrationNotice {lost} | null`：免费、只读，不含文档文字。没有迁移过、`lost` 为 0、已经关掉、或者不是 Word 工程，返回 `null`。
- `lost` 只数"迁移前有位置、迁移后没有"的条数（Zoe），包括引文锚点、插入点、导师便签和个人标注。
- `dismissWordMigrationNotice(ProjectRef) → null`：用户点了「知道了」，幂等。
- 不新增 JSON Schema，只是接口类型；没有新的错误码。旧工程打开时多一张表 `word_migration`（存储迁移 15，只存枚举、整数和时间）。版本号合并时取 main+1。
## 0.5.36 Word 直接编辑存为新版本（W3 Word 半）

`saveUserEdit` 接上 Word。只放宽，旧请求和旧拒绝照样合法，不需要数据库迁移：

- **请求**：`SaveUserEditFile` 变成两种形态之一：原来的文本形态（类型改名 `SaveUserEditTextFile`，字段不变），或新的 `SaveUserEditWordFile {file, baseSha256, paragraphs}`。`paragraphs` 是基础版本 .docx 的每个 readDocxText 段落（空段也算）在编辑器里改完后的文字，按顺序，由 Kai 的 `viewParagraphTexts` 逐段读回；`null` 表示没读回（没动过的移动段），用户改过的段不会是 `null`。编辑器的 docx 字节从来不收：新版本的字节由补丁 worker 在父版本自己的字节上写。
- **拒绝的新原因**（都是 `invalid_input`，带 `file_index`，草稿保留）：
  - `paragraph_count_changed`：草稿段数和基础版本不一样（第一版锁住段落结构），不带位置；
  - `moved_paragraph`：改了带修订移动文字的段，带 `paragraph`；
  - `in_tracked_change`：改动碰到导师的修订（导师插入里面或紧贴它的两头打字、在导师删除的位置打字或删改跨过它、修订放不上位置的段里任何改动），带第一处的 `paragraph` 和碰到的改动数 `count`；
  - `unsupported_content`：碰到 Word 的特殊内容（域、公式、制表符等），服务端知道是哪段时带 `paragraph`（新打的字里有制表符、换行或其他控制字符），补丁 worker 整批拒绝时不带。
- **不变量**（Node 和浏览器共用）：
  - 这四个原因都必须带 `file_index`；
  - `moved_paragraph` 和 `in_tracked_change` 必须带 `paragraph`，`overlap` 和 `unsupported_content` 可以带，其余原因不能带；`paragraph` 是草稿里的段落序号（第一版锁住段数，所以等于基础版本的序号）；
  - `in_tracked_change` 必须带 `count`，`overlap` 可以带，其余不能带；
  - `line` 只配 `overlap`，和 `paragraph` 二选一。
- 文案（Max 4a81ff96）：`paragraph_count_changed` → `word.edit.paragraphCountChanged`；`moved_paragraph` → `word.edit.saveRefused.uncertain`；`in_tracked_change` → `word.edit.inRevision`；`unsupported_content` → `word.edit.unsupportedContent` / `.unlocated`；Word 的 `overlap` 用 LaTeX 那句，把行换成节和段。段号一律经界面的公共函数换算成节和段。

## 0.5.35 Word 段落标出标题行

`WordParagraph` 增加可选的 `heading: true`：这一段本身就是标题，它带的 `sectionTitle` / `sectionNumber` 就是从它开始的这一节（标题段落自己带新的一节，不是上一节）。只用于显示：右栏位置标签据此把落在标题那一行上的批注或标注写成「第 3.1 节 · 标题」（Max），不用按文字去猜（Zoe、Remy）。来源是 `readDocxText` 认出的标题段落（标题样式、首段文字非空），worker 读取结果里多一个 `headings`（这些段落序号，严格升序，每个都有 `sections`），客户端逐项核对。只加字段，旧数据照样合法，不需要数据库迁移。

## 0.5.34 应用信息带出 Word 显示方式（W1b）

- `AppInfo` 加必填 `wordMode: 'pdf' | 'docx'`，只读，就是主进程交给 AppService 的那个值（`wordModeFor` 算出：打包版只认配置，`PAPERPANEL_WORD_MODE` 只在没打包的开发版生效）。不是用户设置，不存盘。
- 渲染进程从 `getAppInfo` 读：只有 `docx` 且工程是 Word 时，阅读器显示 Word 文档本身（`getWordDocument`）；其余照旧显示 PDF。

## 0.5.33 斜杠命令出卡（P35-75）

- 新方法 `runAssistantCommand(RunAssistantCommandRequest)`：`review`（`presetId`，可选 `text` 作重点）、`edit`（`text` 作指令，必须带 `context`：选区或意见）、`remember`（`text` 过 `checkMemoryText`，可选 `scope`、`kind`，默认 project / other）。不调模型、不花点、不计免费轮次；创建时查 `assistant_chat`，付费动作的权益仍在估价和确认时查。只给编辑面板的 IPC 用。
- 结果 `AssistantCommandResult {message, action? | memory?}`：一条 `kind: 'command'` 的用户消息和恰好一张卡，卡挂在这条消息上，`proposed_by: 'user_command'`。命令消息不发给模型、不算一轮、构造历史和压缩时统一跳过（`kind` 和 `command` 同时出现，只用户消息可以带）。`/remember` 的命令消息不存文字（`text` 留空，原文只在记忆卡上），卡片被拒绝或记忆被删后不留副本；`/edit` 的请求不接受 `patch` 上下文。
- `AssistantActionProposal` 和 `AssistantMemoryProposal` 加可选 `proposed_by`（`assistant` / `user_command`，缺省按 assistant）；只是来源标记，估价、确认、权益、先占后做都不按它分支。
- `modify_on_demand` 的目标加第三种 `{selection_id}`：`/edit` 带的选区经核对（PDF 哈希和字形，或 docx 哈希和 `readDocxText` 文字）后存成服务端的选区记录（迁移 14，随会话删除，只属于创建它的项目和会话，导出和助手读工具读不到），卡片参数里只放 id、不带位置。估价和确认时各取一次，在选区自己那一版（记录里的版本）上再核，卡片的当前版本必须就是这一版，用户换到别的版本是 `selection_stale`；`selection_stale` / `selection_uncertain`。`propose_action` 提 `selection_id` 一律拒。
- 先校验后落库：被拒的命令不写消息也不写卡。错误都是 `invalid_input`：`{reason: 'memory_rejected', cause}`、`{reason: 'selection_required'}`、`{reason: 'command_rate_limit'}`（每会话每分钟 20 条，主进程计，重启清零）、`{reason: 'command_total_limit'}`（500 条命令消息）、`{reason: 'command_pending_limit'}`（待确认卡 20 个，兜底）。新命令或新一轮都会让本会话所有 pending 卡 `expired`（`new_turn`）。
- 向后兼容：新字段都可选；不动已发布的迁移 12、13。

## 0.5.32 Word 上的个人标注（docx 模式）

`wordMode = 'docx'` 时，Word 稿的个人标注直接画在 docx 上，不经过 PDF。只放宽，旧记录照样合法，不需要数据库迁移：

- **创建**：`CreateUserAnnotationRequest` 变成两种形态之一：
  - 原来的 PDF 形态，类型改名 `CreateUserAnnotationPdfRequest`，字段不变；
  - 新的 `CreateUserAnnotationDocxRequest {projectId, revisionId, selection, color, note}`，`selection` 就是 0.5.28 的 `ModificationDocxSelection`。
  - 服务端先查权益（`pdf_annotate`，和 PDF 一样，Cindy、Susan 定），再用 `verifyDocxSelection` 核对：版本、散列、移动段落、逐字相等。核对通过后，存选区的 `{paragraph, start, end}`。
  - `quote` 和前后文由服务端从这一版段落原文取，不收客户端传来的文字（Zoe、Susan）。
  - 不要求唯一，因为位置是用户自己选的。
- **存下的标注**：docx 形态不带 `pdf`，带 `source`（docx，`precision: char`）和 `source_method: 'docx_selection'`。这个值是明确的标记（Zoe）：`pdf` 那条路凭它认出是 docx 上画的，按未定位显示，不靠"没有 `pdf`"去推断。其余标注照旧必须带 `pdf`。
- **`view`**：`located` 要么带 `pdf`（和以前一样），要么只带 `source` + `source_method: 'docx_selection'`，后者只在 `docx` 模式显示。跨版本只按位置沿用：父版本区间经补丁平移，没被碰到、并且原文逐字相同才算 `located`；被碰到算 `patch_modified`；其余算 `unlocated`；不经过唯一性判断（Zoe d7cd3053）。
- **不变量**（Node 和浏览器共用）：
  - `docx_selection` 不带 `pdf`，必须配 `char` 精度的 docx `source`；
  - 没有 `pdf` 的标注，或没有 `pdf` 的 located `view`，必须是 `docx_selection`；
  - `source_method` 和 `source.kind` 对得上。

## 0.5.31 Word 在 docx 上时不渲染（W3）

- `ApplyPatchesResult.jobId`、`SaveUserEditResult.jobId` 改成可选：只有当新版本确实要渲染时才带。
- `RevisionSummary.render_status` 加 `not_needed`：Word 工程在 `docx` 模式（Word 直接在 docx 上显示和定位）下的新版本，不转 PDF、不建渲染任务。界面对这个值、以及任何不认识的值，都什么都不显示（Max）。
- 共用不变量：这两种结果里，`revision.render_status` 是 `not_needed` 时一定不带 `jobId`，其余情况一定带。服务端只在 `docx` 模式下的 Word 工程给 `not_needed`，`pdf` 模式和 LaTeX 照旧。
- 去掉渲染任务以后，"同时只有一个写入"由 `withProjectLock` 包住 AI 补丁、撤销、用户编辑三个入口的全程来保证，`expectedCurrentRevisionId` 和父版本清单散列照旧核对（Susan）。

## 0.5.30 Word 里的导师批注和修订（W1b）

- 新接口 `PaperPanelWordViewApi.listWordMarks(RevisionRef)`，结果 `WordMarks {revisionId, marks: WordMark[], formattingChanges}`。给 Word 阅读视图旁边的「导师批注」栏用。
- 检查和 `getWordDocument` 一样：入口先查 `pdf_annotate`、只认 Word 工程、版本属于项目、核对散列和大小上限；在导师 Word 的 worker 里提取，不另解析一遍；不返回路径。
- `WordMark {id, kind, author?, date?, quote?, text?, inserted?, deleted?, replies?, position?, positionStatus, positionReason?}`：`kind` 为 `comment / insert / delete / replace / move`，`replace` 是同一作者紧挨着的删除和插入，由服务端合成（Max）；作者、时间没有时不出现，不填空字符串。
- 位置：`position {paragraph, start, end}` 用 `readDocxText` 坐标，删除是零宽的点；`positionStatus` 为 `located / uncertain / unlocated / pending`，只有 `located` 带 `position`（Zoe），`positionReason`（`moved / footnote / deleted`）只跟 `uncertain`。这一版一律 `pending`，换算由 W2 补（Kai）。
- 格式修订只计数：`formattingChanges`，不进 `marks`。
- `unplacedParagraphs?: number[]`（升序）：含导师修订、但位置给不出来的段落，编辑器先拦住（Max、Jude、Cindy）；和位置来自同一个换算函数。**缺失表示还没算**（W2 接上之前一律不带），接上后没有就是空数组；编辑模式要求它存在才能打开。
- **上限**（core 导出 `WORD_MARK_LIMITS`）：条数、回复条数、每段文字、总字数。超了整份拒绝，`invalid_input`，`details {reason: 'word_marks_too_large', of, limit}`，不截断（Cindy）。

## 0.5.29 Word 定位不用 PDF（W2 的契约）

- `Anchor.unlocated_reason` 加 `ambiguous`：Word 工程在 `docx` 模式下，引文在 `readDocxText` 文字里出现不止一处，就不给位置。写成 `status: unlocated, unlocated_reason: ambiguous`，不带 `source`、不带 `pdf`，也不带"第一处"（不变量，Node 和浏览器共用）。`pdf` 模式下仍按旧写法 `exact`/`fuzzy` 加 `ambiguous: true`，W5 删掉。
- `docx` 模式下定位到的 Word 锚点只有 `source`（`source_method: docx_alignment`），没有 `pdf`；`matched_text` 是 Word 段落里匹配到的文字。
- 版本号合并时取 main+1。

## 0.5.28 助手引用在 Word 上直接核对、docx 选区（W4）

Word 改为直接在 docx 上定位（W2、ADR 0032）以后，对话助手的引用也在 docx 上核对。只放宽，旧记录照样合法，不需要数据库迁移：

- `AssistantCitationView.status = located` 有两种形态：**PDF 上的**（`page` + `pdf`，`source` 可选，和以前一样）；**docx 上的**（Word 工程在 `wordMode = 'docx'` 下）：只带 `source`（`kind: 'docx'`，必带 `precision`，`char` 或 `paragraph`），不带 `page` 和 `pdf`。页码只做显示，不存、不判定（Zoe）。普通文字源（`kind: 'text'`）不能单独当 located。
- `AssistantCitationDisplay`：`located` 要么带 `page`，要么带 docx 的 `source` 且不带 `page`、`pdf`；`origin_only` 只要求 `revision_ordinal`，原修订在 PDF 上定位时才带 `page`。
- 读的一方：`wordMode = 'pdf'` 那条路读到没有 `pdf` 的 located（开发时用 `docx` 跑过的工作区），按未定位显示，不报错，也不补 PDF 位置（Zoe）。
- 不变量（Node 和浏览器共用）：上面两条形态；docx 形态缺 `precision`、带 `page` 或只带 `pdf` 都不合法。
- **docx 选区**（Cindy 定，Zoe、Jude 补；W3 跟着用）：`ModificationSelection` 变成两种形态之一：原来的 PDF 选区（类型改名 `ModificationPdfSelection`，字段不变）和新的 `ModificationDocxSelection {kind: 'docx', revisionId, sha256, paragraph, start, end, quote: {exact}}`。坐标是 `readDocxText` 的段内 UTF-16 下标，和 Word 补丁、`DocxSourceLocation` 同一口径；只有数字和文字，没有路径；只在一段之内。`sha256` 是这一版源 docx 的字节哈希，也就是产物键 `docx:` 后面那个值。
  - 位置只当提示：服务端核对 `revisionId` 是请求里的修订、`sha256` 是这一版、`readDocxText` 在 `[start, end)` 的原文和 `quote.exact` 逐字相等（不归一化，不要求唯一）。对不上报 `selection_stale`；落在移动段落里报新原因 `selection_uncertain`（`AssistantInvalidInputDetails`）；超过 4,000 码点报 `context_too_large`。渲染进程用 `fromViewRange` 换出这个形态，换不出来就把选区按钮置灰。
  - 不变量：`start < end`，`quote.exact` 的长度等于 `end - start`。
  - 在 `wordMode = 'pdf'` 的路上，docx 选区一律拒绝：助手报 `selection_stale`，修改报 invalid_input（要等 W3 的 Word 路）。

## 0.5.27 Word 阅读接口（W1a）

- 新接口 `PaperPanelWordViewApi.getWordDocument(RevisionRef)`，结果 `WordDocument {revisionId, bytes, sha256, paragraphs: WordParagraph[]}`，`WordParagraph {text, moved?: true, sectionTitle?, sectionNumber?}`。给应用内的 Word 阅读视图用（ADR 0032）。
- **权益**：入口先查 `pdf_annotate`，和 `getDocumentBytes` 同一项；以后放宽，两处一起放宽（Susan）。没有权益时不读文件、不起 worker。
- 只认 Word 工程；`revisionId` 必须属于这个项目（否则 `not_found`）；读清单里这一版的 .docx，先核对清单散列（对不上 `conflict`）和大小上限（`DOCX_LIMIT`，超了 `invalid_input`），再在 Word worker 里过一遍 `readDocxText`，读不出来 `invalid_input`，一个字节都不给。响应里没有路径。
- `paragraphs` 来自同一次读取，和 `readDocxText` 的段落逐项对应：第 i 项就是锚点里 `paragraph: i` 那一段，空段落、只有书签的段落也占位，不过滤、不合并（Zoe）。`moved` 标出含"移动"修订的段落，等 W2 的 worker 输出带上它以后才出现。
- `sectionTitle` / `sectionNumber`：最近一个标题，只用于显示，不参与定位（Max、Zoe、Cindy）。现在 `sectionTitle` 是 `readDocxText` 的 `section` 原样，`sectionNumber` 不出现；W2 拆出编号、补上自动编号，算不准就不给，字段不变。

## 0.5.26 用户编辑重叠时说出位置

`ModificationUserEditRefused` 在 `cause: overlap` 时可以带 `file_index`、`line`（文本文件：这个文件在请求里交上来的那份文本，也就是用户草稿里，第一处冲突所在的行，从 1 开始）或 `paragraph`（Word：草稿里的段落序号，第一版段落数锁死，所以和基础版本一致；W3 的 Word 半边用），以及 `count`（和第一个冲突版本重叠的改动数，后面版本才冲突的不算，当下限用）。只有数字，不带文字和路径。不变量：这三个只配 `overlap`；`line` 和 `paragraph` 只能有一个，有位置就必须有 `file_index`；`file_index` 现在也可以配 `overlap`。编辑器按 Max 的文案说"{文件} 第 {行} 行附近和新版本的改动重叠了"，并能跳到草稿里那一行。

## 0.5.25 LaTeX 编辑器（task #357）

- 新接口 `PaperPanelLatexEditorApi`（`interfaces/latex-editor-api.ts`），只对 LaTeX 工程，由主进程从编辑器的 IPC 提供：`getLatexEditorState`、`readLatexSourceFile`、`saveLatexDraft`、`compileLatexDraft`、`latexDraftJumpToPdf`、`latexDraftJumpToSource`、`discardLatexDraft`、`closeLatexEditor`。请求和不带字节的结果在 `source-document.schema.json` 的 `$defs`（`Latex*`、`ReadLatexSourceFileRequest`、`SaveLatexDraftRequest`、`CompileLatexDraftRequest`），带 PDF 或图片字节的结果（`LatexDraftCompileOk`、`LatexSourcePreview`）是接口文件里的 TS 类型，和 `getDocumentBytes` 一样。上限是导出的常量 `LATEX_EDITOR_LIMITS`。
- **路径**：所有 `file` 都是这个版本清单里的路径（`source/<rev>/…`），不许绝对路径、`.`/`..`、反斜杠和控制字符；服务再按清单核对。
- **草稿和版本**：⌘S 只存草稿再编译，打字停下来不编译（负责人定）。新版本只由 `saveUserEdit`（0.5.24）生成：点“存为新版本”或离开编辑器时，界面先调它；被拒时草稿原样保留并说明原因。`closeLatexEditor` 只释放预览，**绝不丢草稿**；`discardLatexDraft` 只在用户明确确认“放弃改动”后调用。草稿退出和崩溃后还在，下次打开接着用。导出、修改记录、助手和修改 agent 都读不到草稿。
- **权益**：编辑、⌘S、存为新版本都免费。草稿预览算 PDF 预览：`compileLatexDraft` 在编译之前检查 `pdf_annotate`，没有就报 `entitlement_required` 错误（不是跳过，不起编译进程）；凡是返回 PDF 字节的地方（包括 `readLatexSourceFile` 的 PDF 插图）都走同一项检查。以后要放宽，必须和 `getDocumentBytes` 一起放宽。
- **编译结果** `LatexDraftCompileResult`：`ok`（`buildId`、PDF、读工程外文件的提示 `warnings`）/ `failed`（1–50 条问题，行号是草稿自己的，说明清洗过、≤ 200 字）/ `skipped`（`render_busy`、`too_large`、`timeout`、`sandbox_unavailable`、`tools_missing`、`unsupported_engine`）/ `cancelled`（被同一项目更新的一次 ⌘S 取代）。编译走操作系统沙箱和自检（ADR 0031），没有沙箱就不编译。
- **上限**：草稿 PDF 64 MB，单张图片或 PDF 插图预览 16 MB；超过就报 `invalid_input`，`details` 为 `LatexEditorPreviewTooLarge {reason: 'preview_too_large', limit_bytes}`，不过 IPC。
- **互跳**：`LatexDraftPdfBox`（页、左上角为原点的 pt 坐标）和 `LatexDraftSourceLine` 只用于导航，只查本项目最近一次成功的编译，不存储、不当锚点（Zoe）。
- 见 [源工程接口](../../docs/api/source-documents.md#0525-latex-编辑器)。

## 0.5.24 用户自己改的保存为新版本（W3 的契约）

- `Revision.origin` 和 `RevisionSummary.origin` 加 `user_edit`：用户在 LaTeX 编辑器或 Word 里直接改的，保存成的新版本。**只由主进程设**，只给从编辑器 IPC 进来的调用；助手、卡片、工具、计划都设不了，渲染进程也不能传。不变量：必须有父版本、不能以自己为父；和 `patch` 一样可以被撤销（`undone`），不在当前链上时必须是 `undone`。
- `Patch.action` 为 `user.manual` 的补丁不属于任何运行（没有 `run_id`），作者必须是用户（Node 和浏览器共用的不变量）。
- 新接口 `PaperPanelUserEditApi.saveUserEdit`，请求 `SaveUserEditRequest {projectId, baseRevisionId, expectedCurrentRevisionId, files: [{file, baseSha256, text}]}`（1–200 个文件；`file` 是相对路径，不许绝对路径、`.`/`..`、反斜杠和控制字符；单个文件不超过 2,000,000 个字符，总量由服务限），结果 `SaveUserEditResult {projectId, revision, patchIds, jobId}`。主进程逐文件比出最小补丁（一处改动一个补丁，没改的字不进任何补丁），不限补丁条数，只限大小。当前选中的版本已经不是基础版本时，按区间把补丁挪过去，重叠就拒绝。
- `ModificationError.details` 加 `ModificationUserEditRefused {reason: 'user_edit_refused', cause}`，`cause` 为 `base_changed` / `overlap`（配 code conflict）或 `unknown_file` / `no_change` / `too_large` / `invalid_text`（配 invalid_input），不可重试，不带文件内容和路径；按文件拒绝的三种（`unknown_file` / `too_large` / `invalid_text`）带可选的 `file_index`（请求里第几个文件），让编辑器说出是哪个文件（Max 的文案），不带路径。code 和 cause 的对应、`file_index` 只配按文件的原因，都是共用不变量。
- 修改记录加事件 `user_edited`（谁做的：用户；归在"修改"组）：`revision_id` 必带，`details {base_revision_id, patch_ids, file_count, change_count}`，不变量要求 `change_count` 等于补丁数、文件数不超过改动数。界面写"你 · 直接编辑 · 第 N 版"（Max）。
- 见 [修改接口](../../docs/api/modifications.md#0524-用户自己改的保存为新版本) 和 ADR 0032。

## 0.5.23 计划模式

论文对话助手的计划模式（P35-80，ADR 0029 第 14.3 条）。只是追加，旧记录照样合法：

- `AssistantPlan`：模型提议的多步计划。`{id, message_id, session_id, title, steps (1–8), plan_version, status, stop_reason?, stopped_at_step?, expired_reason?, estimate?, cap_points?, receipt?, created_at, updated_at}`。
  - `status`：`pending / running / done / stopped / expired / declined`。`stop_reason`（只跟 stopped）：`cost_limit / user / step_failed / interrupted`；`stopped_at_step` 写停在第几步。`expired_reason`（只跟 expired，也就是还没开始的计划）：`new_turn / estimate_expired / revision_changed / memory_changed`。
  - `estimate`（`AssistantPlanEstimate`）只在 pending 时有，绑 `plan_version` 和记忆，一次一用；开始执行时它的 `points_max` 成为 `cap_points`，之后不再变（Susan）。`cap_points` 和 `receipt` 在开始执行后才出现。
  - **读时派生、不落库**：`current_step`、`spent_points`（按保守算：已报的用量，加上还占着或没确认的那几步按占用的上限计入）、`usage_confirmed`。
  - `title` 单行、≤ 80 码点，清洗规则同 `AssistantText`。
- `AssistantPlanStep`：`{description, params, proposal_id?, state?, needs_reestimate?}`。`description` 是模型写的一行（≤ 200 码点），里面写的页码或位置**从不当位置用**（Zoe），位置只来自这一步卡片上的引用；`params` 就是动作卡片的参数（不能带位置、页码或金额）。`proposal_id` 是这一步出现时生成的卡片。`state` 读时派生：`waiting / awaiting_confirm / awaiting_review / running / done / skipped / failed / interrupted / unavailable`；`needs_reestimate` 只跟 `awaiting_confirm`（卡片估价过期）。
- `AssistantActionProposal` 加 `plan_id` 和 `plan_step`（1–8），同进同出：这张卡是哪份计划的第几步。存储层保证同一个 `(plan_id, plan_step)` 只有一张未过期的卡，同一项目只有一份 running 计划。
- 请求：`AssistantPlanRequest {projectId, planId}`（估价、停止、拒绝），`UpdateAssistantPlanRequest`（只在 pending 时：保留的步骤按新顺序列出，每步用 `from` 指向当前版本里的步骤号；只能改说明和卡片本来就能改的文字字段，不能新增步骤），`StartAssistantPlanRequest {projectId, planId, planVersion, estimateId}`。`AssistantMessagePage` 加可选的 `plans`。
- 不变量：stop/expired 原因和状态同进同出；估价只在 pending、绑 `plan_version`；`cap_points`、`receipt` 当且仅当已开始；`current_step`、`stopped_at_step` 不超过步骤数；每步各有自己的卡；只有 waiting 的步骤可以没卡。

## 0.5.22 动作卡片上带不带记忆

`AssistantActionProposal` 加两个可选字段，和审稿会话、修改运行上的同名字段一个意思（P35-25，Cindy、Max）：`memory_omitted`（估价时启用了但超出 4000 码点、这次带不上的条数，至少 1，全部带上时不出现）和 `memory_disabled: true`（估价时设置里关掉了记忆）。不变量：`memory_disabled` 不能和 `memory_ids`、`memory_omitted` 同时出现。`expired_reason` 加 `memory_changed`：估价之后要带的记忆变了（关了开关、加了、删了或改了文字），确认时在占用额度之前让卡片失效，要求重新估价（Kai、Susan）。版本号按合并时 main + 1。

## 0.5.21 长对话压缩

论文对话助手的长对话压缩（P35-70，ADR 0029 第 14.1 条）。只是追加，旧记录照样合法：

- `AssistantSummary`：一段由模型写的摘要，代表一个对话最旧的若干轮。字段 `{id, session_id, covers_through_seq, covered_turns, revision_id, version, text, charge, points?, created_at}`。`text` ≤ 4000 码点，只允许换行，不能有其他控制或格式字符，也不能有引用括号 `⟦ ⟧`（存之前去掉）。`covered_turns` 数的是轮：用户问一次、助手答一次算 1 轮，回答被取消或出错的问题也算 1 轮（Max）。必填的 `charge: 'free' | 'pending' | 'charged'`（Cindy）：`free` 是免费轮次里的压缩，不写点数；`pending` 是用量还没确认，摘要卡写"用量确认中"；`charged` 时带 `points`。不变量：`points` 当且仅当 `charged` 时出现。每次压缩写一条新的，不覆盖旧的；删掉被覆盖的某一轮或整个对话时，覆盖它的摘要一起删。
- `AssistantMessage.history_compressed: {summary_id, covered_turns, covers_through_seq}`：这一轮把最旧的轮次换成了摘要发给模型，界面在 `covers_through_seq` 之后画"更早的 N 轮已压缩成摘要"。压缩失败退回截断时不带它，只有 `history_truncated`。两个字段可以同时出现：最旧的几轮直接没带，后面的几轮压成了摘要，界面从上到下先写截断那行、再写摘要那行（Max）。不变量：只有回答能带；`covers_through_seq` 小于这条回答的 `seq`；`covered_turns` 不超过 `covers_through_seq`（摘要上同理）。
- `AssistantSummaryRequest {projectId, sessionId, summaryId}` 和接口 `getAssistantSummary`：摘要卡展开时读；摘要已被删除时回 `not_found`。
- `AssistantCompileCheck.unreadable: true`（Max / Cindy）：编译没通过、但一条问题都读不出来时用它，不再存一句写死的文字。不变量：`failed` 时 `problems` 和 `unreadable` 必须有一个、不能都有；其他状态都不能带 `unreadable`。界面按语言显示自己的那句。
- `UsageRecord.caller.purpose`：可选，目前只有 `'compress'`，表示这条用量是压缩请求（它有自己的 `run_id`，回答的用量合计两个 run）。


## 0.5.20 修改确认时记忆有变动

`ModificationError.details` 加 `ModificationMemoryChanged` 分支：`{reason: 'memory_changed'}`，不允许其他键，只和 code conflict、retryable false 一起出现（Node 和浏览器共用的不变量）。`startModification` 确认时重新挑一次记忆，和估价时挑的不一样（加了、删了、改了文字或类别、关掉了开关）就返回它：不建运行记录、不建任务、不占额度，这张估价已作废，界面提示"记忆有变动，请重新估价"（`action.memoryChanged`）。和估价过期（conflict，没有 details）分开。见 [修改接口](../../docs/api/modifications.md#0520-确认时记忆有变动)。

## 0.5.19 助手记录上的"查了哪些"、编译检查、修改卡片结局和来源

只加可选字段，老数据照样合法（P35-10 后续，Max）：
- `AssistantMessage.tools_used`（≤ 30 条，`AssistantToolUse`）：这一轮回答读过什么，只有工具名和参数里的数字（节号、页码、文件序号、版本序号），不放查询串、原文或 id，同一项只出现一次。提议工具和编译检查不列。只有助手消息可以带。
- `AssistantMessage.compile_checks`（≤ 5 条：每轮最多跑 3 次，另各一条 `turn_limit` / `plan_limit`，`AssistantCompileCheck`）：这一轮的编译检查。`failed` 带 1–10 条清洗过的问题（源文件序号、本轮修订的行号，或"在这次改动里"、≤ 200 码点的说明），`skipped` 带原因，`passed` 两样都不带；`discarded` 是交给这次检查的改动里落位失败或被 LaTeX 策略挡下、没编译的条数。`turn_limit`、`plan_limit` 各最多一条，真正跑了的（不算这两种）最多 3 条。不放路径和日志原文。
- `AssistantActionProposal.modification_outcome`（`AssistantModificationOutcome`，只在读取时按修改记录同一个 `modificationOutcome` 派生，不落库；只有修改卡片带）：`{outcome, proposed?, revision_ordinal?, stop_reason?}`。`outcome` 引用 change-event 里新命名的 `ModificationOutcome`（值不变，`ChangeLogEntry.outcome` 也改成引用它）；`revision_ordinal` 和 `applied` 互相要求；`stop_reason` 和 `no_patches` 互相要求，取值是 modification 里新命名的 `ModificationStopReason`（值不变，`ModificationRun.stop_reason` 也改成引用它）；`proposed` ≥ 1，只跟 `pending` / `applied`。
- 审稿会话 `Session` 和修改运行 `ModificationRun` 加可选的 `origin`（`AssistantOrigin`）：从对话卡片发起时，主进程在建这条记录的同一个事务里写进去，修改记录直接从事实上读（Kai、Jude）。手动入口没有这个字段；渲染进程不能传。
- `ReviewRequest` 加可选 `focus`（只是 TypeScript 接口）：`SingleReviewConfig.focus` 交给审稿人时作为数据放进提示词，不是指令；没有时提示词和以前逐字节一样（P35-25）。
- `AssistantInvalidInputDetails` 加 `{reason: 'selection_stale'}`（选区来自另一个版本的 PDF）和 `{reason: 'source_unavailable'}`（有源文件的工程读不出源文件；从不改读编译出的 PDF）。

## 0.5.18 免费轮次的恢复时间

权益快照 `EntitlementSnapshot` 加可选的 `quota_resets_at: {assistant_turns?: Timestamp}`，写某个计次配额下次恢复的时间；免费对话轮次现在一直累计，所以不出现。另外说明：交给界面的快照（`getEntitlements`、`onEntitlementsChange`）里，`quotas.assistant_turns` 是剩余轮数（ADR 0029 第 12 条）。

## 0.5.17 记忆带进审稿和修改

审稿会话 `Session` 和修改运行 `ModificationRun` 在 `memory_snapshot` 旁边加两个可选字段：`memory_omitted`（启用了但超出 4000 码点没带上的条数，至少 1，全部带上时不出现）和 `memory_disabled: true`（开始时设置里关掉了记忆）。共用不变量：`memory_disabled` 不能和 `memory_snapshot`、`memory_omitted` 同时出现。三种情况：都没有 = 当时没有记忆或是老记录；`memory_disabled` = 关掉了；`memory_omitted` = 有没带上的。`SettingsUpdate` 加 `assistant.memory_in_review_and_modify`。`ReviewRequest` 加可选 `userPreferences`、`EstimateRequest` 加可选 `extraChars`（只是 TypeScript 接口）。见 ADR 0029 第 8 条。

## 0.5.16 补丁的 LaTeX 策略丢弃原因

`ModificationRun.discard_reasons` 加枚举值 `policy_blocked`，`discard_counts` 加同名键（task #340）。修改 agent 提出的 LaTeX 改动，落位后的结果窗口（替换的那几行加前后各一行）如果含不允许的命令（shell escape、读写文件、引入宏包、`\catcode` / `^^` 之类，或读文件命令带项目外路径），在放进差异预览之前丢弃，记这个原因。规则和编译检查共用 `compileCheckPolicy`（P35-85）。只是追加，旧的运行记录照样合法。

## 0.5.15 修改记录的读取和导出接口

`change-event.schema.json` 加 `$defs`：`ChangeLogFilter`、`ChangeLogListRequest`（必带界面时区 `timeZone`）、`ExportChangeLogRequest`（`markdown` / `csv`）、`ChangeLogBackfillRequest`、`ChangeLogEntry`（读时派生的一行，不存储；`kind` 多一个 `revision_switches`）、`ChangeLogPoints`（`spent` 是正数或 null，从不为 0）、`ChangeLogCounts`、`ChangeLogPage`（带 `backfill: done | failed`）、`ChangeLogBackfillResult`。独立接口 `PaperPanelChangeLogApi`：`listChangeLog`、`exportChangeLog`（结果复用 `ModificationExportResult`）、`retryChangeLogBackfill`。请求只有 id、枚举、搜索文字和时区，没有路径。见 [docs/api/change-log.md](../../docs/api/change-log.md) 和 ADR 0030。

## 0.5.14 论文对话助手和修改记录的契约

依据 [ADR 0029](../../docs/adr/0029-paper-assistant.md) 第 11 条和 [ADR 0030](../../docs/adr/0030-change-log.md) 第 3 条（P35-01）。只加 Schema、生成类型、校验器和独立的 `PaperPanelAssistantApi`，不挂 IPC、不写服务；表在 P35-01 的存储 PR 里建。

- 新文件 `assistant.schema.json`（顶层 `AssistantMessage`）：会话、消息、引用、引用 × 修订的核对结果（`AssistantCitationView`）和读时派生的标签状态（`AssistantCitationDisplay`）、动作提议（带 `params_version` 和回执）、记忆和记忆提议、记忆快照、来源 `AssistantOrigin`、估价和用量、推送事件、请求和错误 details。
- 新文件 `change-event.schema.json`（顶层 `ChangeEvent`）：修改记录的存储形状，`id` 必须是 `<kind>:<事实 id>`，每种 kind 的 `actor` 固定、`details` 封闭。
- 已有契约的增量（全部可选，旧数据照常读）：`SingleReviewConfig.focus`（≤ 500 码点）；审稿会话 `Session` 和 `ModificationRun` 的 `memory_snapshot`（合计 ≤ 4000 码点，条目不重复）；`FeatureKey` 加 `assistant_chat`；权益 `quotas` 文档写明 `assistant_turns`；`Settings.assistant.memory_in_review_and_modify`（缺省按 true）；用量记录的 `caller.module` 文档写明 `assistant`。
- 文字字段一律不收控制字符和格式字符（与 `ModelText` 同一组）；回答允许换行，用户的话允许换行和制表符。
- Node / 浏览器共用不变量（`assistant-invariants.ts`）：消息按角色区分字段、停止原因和状态对应；产品引文只在源文字里找到唯一一处时存在；只有 `located` 带位置；动作提议的状态、回执、结果、失效原因成对出现，结果的 id 与动作种类对应；记忆提议的拒绝原因和记忆 id；修改记录的 id 前缀和互斥字段。
- `checkMemoryText(text)`：记忆写入前的检查（密钥样式、路径、网址、邮箱、电话、控制字符、长度），返回拒绝原因或 null；`ASSISTANT_MEMORY_LIMITS`（每条 300 码点、项目 50 条、个人 30 条）。

## 0.5.13 关掉差异预览

`PaperPanelModificationApi` 加 `dismissModification(ModificationRunRequest) → Patch[]`：用户没应用就关掉差异预览时，把这次运行剩下的 `proposed` 补丁标为 `rejected`，返回被标的补丁；重复调用返回空数组。只接受已结束、`stop_reason: submitted`、没有确认回执的运行，否则 `conflict`；运行不存在 `not_found`。免费，不查权益、不读源文件。不加新 schema（复用 `ModificationRunRequest`），已挂 IPC。依据 ADR 0030 第 4 条；修改记录的事件在 P35-60 接上第 12 条迁移后同事务追加。

## 0.5.12 Word 补丁应用的两处放宽

补丁目标扩展名不区分大小写（`.tex` / `.docx`，含风险字符那条检查）；插入两侧上下文同时为空只允许带 `reverts` 的补丁（不分 LaTeX 和 Word；实际用在 Word 单独撤销把整段删除的文字写回空段），正向补丁照旧拒绝。Node 和浏览器共用不变量。

## 0.5.11 带修订痕迹的 Word 导出被拒时的详情

`PatchInvalidInputDetails` 加 `TrackedExportUnsupported`：`{reason: 'tracked_export_unsupported', paragraphs?, patch_ids?, count?}`，段落号最多 5 个非负整数，补丁编号最多 5 个且不重复，count 为正整数，不允许其他键；不变量要求 code 为 invalid_input、段落升序不重复、patch_ids 与 count 成对出现且 count 不小于 patch_ids 个数（Node 和浏览器共用）。

## 0.5.10 补丁对不上时的错误原因

`ModificationError.details` 加 `ModificationPatchStale` 分支：`{reason: 'patch_stale', stale_reason}`，`stale_reason` `$ref` Patch 的枚举，不允许其他键；只和 code conflict、retryable false 一起出现（Node 和浏览器共用的不变量）。应用和单独撤销共用。

## 0.5.9 个人标注按底稿显示

`UserAnnotation` 加可选、只读的 `view`（UserAnnotationView：`revision_id`、`status` 五选一 located / checking / patch_modified / unlocated / revision_failed，`pdf`、`source`、`source_method` 只在 located 时出现）。列出某一版时，同一份底稿里别的版本上画的标注带它；在这一版上画的不带。请求里不接受这个字段（请求定义本来就不允许多余字段）。

## 0.5.7 几何位置批注

`AdvisorAnnotationLocation` 的 unlocated 原因加 `pending`、`revision_failed`、`patch_modified`，用于补丁 / 撤销修订上重新核对几何位置批注。

## 0.5.4 编译失败的修订

`Anchor.unlocated_reason` 和 `target_unavailable` 的 cause 各加 `revision_failed`：编译失败的修订上，继承意见在读取时记成"算过但未定位"，所有修改都被拒绝（优先级最高）。这种锚点和 patch_modified 一样不能带 source 或 PDF 区域。

## 0.5.3 逐原因计数

运行记录新增可选 `discard_counts`（原因 → 条数，只列出现过的），不变量要求合计等于三类丢弃数之和、键集合等于 `discard_reasons`。

## 0.5.2 上下文过长、重叠、补丁页码与版本标题

ModificationError 的 details 增加 `context_too_large` 和余额不足（`points_max`、`available_points`）两个分支；丢弃原因增加 `overlap`；新增只读查询 `locateModificationPatches` 及其请求、结果 Schema（located 带页码和区域，unlocated 分 pending / not_found）；`RevisionSummary.issue_title` 为读取时派生的意见标题（≤120 码点，只在 patch / revert 修订上）。规则见 [修改接口](../../docs/api/modifications.md#052-补充)。

## 0.5.1 模型理由字段

只加字段：`ModificationRun.no_change_reason`（仅 `no_change` 运行）和可选的 `Patch.reason`，类型是新的 `ModelText`（1–500 码点，禁止 Cc/Cf/Cs/Zl/Zp 类字符、U+034F、U+E0100–E01EF 和韩文填充字符）。`sanitizeModelText` 供服务写入前规范化；不变量拒绝非 `no_change` 运行上的理由和孤立代理项。界面纯文本显示，不进任何导出。规则见 [修改接口](../../docs/api/modifications.md#模型写的理由051)。

## 0.5.0 修改动作

新增 ModificationRun、运行限额、独立 UsageReservation、确认回执与请求 Schema，独立导出 `PaperPanelModificationApi`，尚未挂接 IPC。Patch 的新生命周期与旧 applied/reverted 的只读映射、修订派生状态、Word 起点修订痕迹标记、免费撤销与订阅导出、产品配置、保守占用的完整接线规则见 [修改接口](../../docs/api/modifications.md)。Node 和 CSP 浏览器使用同一不变量及拒绝回归。版本升至 0.5.0，旧 JSON 不就地重写。

产品名由 `isValidProductName` 统一校验，Node/browser 配置不变量及 core 的 PDF 导出共用同一函数。名字最多 64 码点，拒绝空白、控制字符、U+2028/U+2029、孤立代理项及 XML 无效字符；带正则符号的名字仍按原字保留。该修复不改 JSON 字段和类型，也不改变 PDF 读回按历史审计名称匹配的规则。

## 0.5.8 LaTeX 风险字符

`Patch.latex_risk_characters` 为可选的 1–10 项数组，元素是单个非 ASCII Unicode 码点，去重并按 `after` 中首次出现的顺序排列。Node/browser 共用不变量要求字符实际出现在 `after`，且只允许 TeX 文字目标；提醒字段不额外改变 after 的允许字符集。旧记录缺省兼容。

字段只由服务在落位后按固定源修订与实际选定引擎生成，客户端请求和模型提议不接受此字段。只对 pdfLaTeX 提醒，源文件已有字符不报告，空集合省略。界面纯文本显示，不改变补丁选择、确认或应用，也不写入导出。详见修改接口。

## 0.5.48 对话上下文：窗口数字和压缩失败标记（ADR 0029 §14.1）

负责人定的新标准（窗口 12.8 万 token、用到 80% 压缩、最近 6 轮保留原文、摘要最长 12000 token）的界面一侧。只新增和放宽，不需要数据库迁移：

- `getAssistantContextUsage(AssistantSessionRequest)` 返回 `AssistantContextUsage {used_tokens, window_tokens, compress_at_tokens}` 或 `null`：圆环用的数字，按下一轮会发出去的内容算（系统提示、工具定义和论文资料、记忆块、较早的对话：已存摘要加它之后的，或全部），不含还没写的问题，没有内容。每一轮结束、压缩完成、切换会话、改了记忆以后会变，界面这几个时候重取，不轮询；算不出来或失败时回 `null`，界面不显示圆环，不画 0%。
- `AssistantMessage.compress_failed`（可选，只会是 `true`）：这条回答需要摘要但没能做出来，是用最近 6 轮和已存的摘要回答的（`history_truncated` 同时为 `true`），界面在回答上方出一条浅黄提示。
- `AssistantSummary.text` 上限 4000 → 20000 个码点（摘要现在最长 12000 token）；放宽，旧摘要照样合法。

## 0.5.49 审稿的补充说明（ADR 0029 §8）

负责人定的：开始审稿时用户能写自己的说明（背景、需求，比如准备投哪里、导师最关心什么），模型据此调整看什么、看重什么。只放宽和新增，不需要数据库迁移：

- `SingleReviewConfig.focus`：上限 500 → 2000 码点，允许换行（其他控制字符照旧不许）。意思从"只是数据"改成**作者自己的说明**：能决定看什么、看重什么，不能改引文规则、输出格式和计费。仍作为转义过的 `review_focus` 数据块放进提示词，估价算进去，没有时提示词逐字节不变。
- 审稿卡片 `start_review.focus` 和 `/review` 命令的文字同样放到 2000 码点、可换行，三处一致。
- `Project.review_note`（可选）：开始面板上一次开始审稿时写的说明，下次预填用。`startReview` 写入或清掉（没写说明时），审稿卡片开始的不改；只存在这个工程自己的数据库里，不跨工程，不进导出、日志和事件；不改 `updated_at`。
- `estimateReview` / `startReview` 先按契约校验整个 `config`，不合法回 `invalid_input`（以前要到存会话时才发现）。

### Desktop Native Agent API

`@paperpanel/schemas/native-agents` exports the PaperStation Desktop event, operation and bridge types. These types are declared independently of the existing persisted paper schemas and the vendor protocols. The Desktop Host validates the operation arguments at IPC admission.

## Dev Note

契约的合法数据示例在 [examples](examples/)。
