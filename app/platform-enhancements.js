'use client';
import { useEffect } from 'react';
export const LOCALES={ar:{label:'العربية',dir:'rtl'},en:{label:'English',dir:'ltr'}};
function run(){try{const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){if(/every two hours|every 2 hours/i.test(n.nodeValue))n.nodeValue=n.nodeValue.replace(/every two hours|every 2 hours/gi,'immediately and at least every 4 hours');if(n.nodeValue.includes('كل ساعتين'))n.nodeValue=n.nodeValue.replaceAll('كل ساعتين','فوراً وعلى الأقل كل 4 ساعات');}}catch{}}
export default function PlatformEnhancements(){useEffect(()=>{run();const t=setInterval(run,2000);const stop=setTimeout(()=>clearInterval(t),60000);return()=>{clearInterval(t);clearTimeout(stop);};},[]);return null;}
