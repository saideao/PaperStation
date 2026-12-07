var c=Object.defineProperty;var t=(e,n)=>c(e,"name",{value:n,configurable:!0});import{displayText as f}from"./docx-gap-marker.js";const g=t(e=>'"'+(/^[\s\u0000-\u001f]*[=+@-]/u.test(e)?"'"+e:e).replaceAll('"','""')+'"',"csvCell"),h=t(e=>e.replace(/\r\n|[\r\n&<\[\]`|\\]/g,n=>n==="&"?"&amp;":n==="<"?"&lt;":n===`\r
`||n==="\r"||n===`
`?"<br>":"\\"+n),"markdownCell");function j(e,n,a){if(!Array.isArray(e)||e.length>1e4||!["markdown","csv"].includes(n)||!["zh","en"].includes(a))throw new Error("Invalid list");const s=a==="zh"?["\u9875\u7801","\u539F\u6587","\u6539\u6210","\u5BF9\u5E94\u610F\u89C1"]:["Page","Original","Revised","Related comment"],l=e.map(r=>{if(typeof r.id!="string"||!Array.isArray(r.pages)||r.pages.some(o=>!Number.isSafeInteger(o)||o<1)||[r.before,r.after,r.title].some(o=>typeof o!="string"))throw new Error("Invalid list item");return[r.pages.length?r.pages.join(", "):a==="zh"?"\u672A\u5B9A\u4F4D":"Not located",r.before,r.after,f(r.title)]}),p=g,i=h,d=n==="csv"?"\uFEFF"+[s,...l].map(r=>r.map(p).join(",")).join(`\r
`)+`\r
`:[s.map(i).join(" | "),s.map(()=>"---").join(" | "),...l.map(r=>r.map(i).join(" | "))].map(r=>"| "+r+" |").join(`
`)+`
`;return new TextEncoder().encode(d)}t(j,"serializePdfChangeList");export{g as csvCell,h as markdownCell,j as serializePdfChangeList};
