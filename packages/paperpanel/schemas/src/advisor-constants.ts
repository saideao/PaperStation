/** Fixed descriptors are application text, never attributed to the advisor as speech. */
export const ADVISOR_TYPE_DESCRIPTIONS = Object.freeze({
  insert: Object.freeze({zh:'导师修订：插入',en:'Advisor revision: insertion'}),
  delete: Object.freeze({zh:'导师修订：删除',en:'Advisor revision: deletion'}),
  replace: Object.freeze({zh:'导师修订：替换',en:'Advisor revision: replacement'}),
  move: Object.freeze({zh:'导师修订：移动',en:'Advisor revision: move'}),
  highlight: Object.freeze({zh:'导师标记：高亮',en:'Advisor annotation: highlight'}),
  underline: Object.freeze({zh:'导师标记：下划线',en:'Advisor annotation: underline'}),
  squiggly: Object.freeze({zh:'导师标记：波浪线',en:'Advisor annotation: squiggly underline'}),
  strikeout: Object.freeze({zh:'导师标记：删除线',en:'Advisor annotation: strikeout'}),
  caret: Object.freeze({zh:'导师标记：插入符',en:'Advisor annotation: caret'}),
  text: Object.freeze({zh:'导师标记：便签',en:'Advisor annotation: note'}),
  freetext: Object.freeze({zh:'导师标记：文本框',en:'Advisor annotation: text box'}),
  comment: Object.freeze({zh:'导师标记：批注',en:'Advisor annotation: comment'}),
});
export const ADVISOR_IMPORT_LIMITS = Object.freeze({repliesPerIssue:200,docxBytes:32*1024*1024,pdfBytes:128*1024*1024,pdfPages:1000,items:10000,extractedTextCodePoints:8*1024*1024});
