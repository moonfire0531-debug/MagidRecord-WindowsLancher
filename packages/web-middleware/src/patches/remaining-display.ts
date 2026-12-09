/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNOfflineRemainingDisplay.java (including 1.7.5 ShopTop.html fallback).
 * Provides graceful Chinese text placeholders for known missing original images,
 * rejects known truncated announce_event_11985.png, and repairs corrupt efe_change02.png arrow.
 */
import { sha256Hex } from '../hash';

export const ARROW_CANONICAL_PATH = 'resource/image_web/regularEvent/extermination/common/efe_change02.png';

const TARGETS = new Set<string>([
  'template/shop/ShopTop.html',
  'template/gacha/GachaTop.html',
  'template/item/ItemImgParts.html',
  'template/event/EventWalpurgis/QuestResultSubBoss.html',
  'js/view/system/AnnounceView.js',
  'js/view/shop/ShopTopPartsView.js',
]);

export function handlesRemainingDisplay(relPath: string): boolean {
  return TARGETS.has(relPath);
}

export function getRemainingDisplayBootstrapScript(): string {
  return `/* Exact reviewed failed-image paths only; successful images retain their styles and nodes. */
(function(){
 if(window.__MAGIA_OFFLINE_DOCUMENT__!==true||window.__cnRemainingDisplay)return;
 var rules={"/magica/resource/image_web/common/icon/gacha/icon_selectable_memoria_ticket_brown_f.png":{"kind":"fee","label":"選べる★4メモリア交換チケット 茶"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_10_f.png":{"kind":"fee","label":"バレンタインスペシャルチケット"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_14_f.png":{"kind":"fee","label":"水着魔法少女2018-2019SPチケット"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_15_f.png":{"kind":"fee","label":"水着魔法少女2020-2021SPチケット"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_16_f.png":{"kind":"fee","label":"水着魔法少女2022SPチケット"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_21_f.png":{"kind":"fee","label":"クリスマス2022SPチケット"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_2_f.png":{"kind":"fee","label":"ハロウィンスペシャルチケット"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_33_f.png":{"kind":"fee","label":"scene0 ver.魔法少女SPチケット"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_3_f.png":{"kind":"fee","label":"クリスマスSPチケット2019-2020"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_4_f.png":{"kind":"fee","label":"クリスマスSPチケット2017-2018"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_5_f.png":{"kind":"fee","label":"クリスマスSPチケット2021"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_6_f.png":{"kind":"fee","label":"お正月スペシャルチケット"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_7_f.png":{"kind":"fee","label":"魔法少女たると☆マギカSPチケット2022"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_8_f.png":{"kind":"fee","label":"魔法少女たると☆マギカSPチケット2020-2021"},"/magica/resource/image_web/common/icon/icon_selectable_special_ticket_9_f.png":{"kind":"fee","label":"魔法少女たると☆マギカSPチケット2018-2019"},"/magica/resource/image_web/gacha/gacha_210_banner.png":{"kind":"gacha","label":"期间限定 神原骏河Pickup扭蛋"},"/magica/resource/image_web/gacha/gacha_210_card.png":{"kind":"gacha","label":"期间限定 神原骏河Pickup扭蛋"},"/magica/resource/image_web/item/set/set_shop_2011_m.png":{"kind":"item","label":"光属性魔法少女育成礼包"},"/magica/resource/image_web/page/shop/detail/set_shop_2011_m.png":{"kind":"detail","label":"光属性魔法少女育成礼包"},"/magica/resource/image_web/announce/announce_event_11985.png":{"kind":"notice","label":""},"/magica/resource/image_web/banner/announce/announce_171121.png":{"kind":"notice","label":""}};
 function plain(s){var t=document.createElement('textarea');t.innerHTML=String(s||'').replace(/<br\\s*\\/?\\s*>/gi,' ').replace(/<[^>]*>/g,'');return t.value.replace(/\\s+/g,' ').trim();}
 function path(img){var a=document.createElement('a');a.href=img.getAttribute('src')||'';return a.pathname;}
 function context(img){for(var p=img.parentNode;p;p=p.parentNode)if(p.__cnRemainingNotice)return p.__cnRemainingNotice;return null;}
 function refresh(img){var c=context(img);if(c&&c.refresh)setTimeout(c.refresh,0);}
 function label(img,rule){
  var value=plain(img.getAttribute('data-cn-missing-label'));
  if(rule.kind==='notice'){
   if(!img.closest('.newsTextField,.popupTextArea'))return '';
   var c=context(img),heading=document.querySelector('#announceTitle .announceMultiLine');value=plain(c&&c.subject)||plain(heading&&heading.textContent);
  }
  if(!value)value=plain(rule.label);
  if(!value)return '';
  var price=plain(img.getAttribute('data-cn-missing-price'));
  return value+(price?' · 价格：'+price:'')+(rule.kind==='notice'||rule.kind==='detail'?'（原图缺失）':'');
 }
 function style(){if(document.getElementById('cnRemainingDisplayStyle'))return;var n=document.createElement('style');n.id='cnRemainingDisplayStyle';n.textContent='.cnRemainingLabel{box-sizing:border-box;color:#58415d;font-family:inherit;white-space:normal;overflow-wrap:anywhere;line-height:1.35;pointer-events:none}.cnRemainingNotice{display:block;min-height:32px;padding:8px 10px;margin:8px 0;background:#fff7ed;border:1px solid #cbb4ca;font-size:16px}.cnRemainingFee{display:inline-block;vertical-align:middle;max-width:172px;padding:2px 4px;background:#fff7ed;border:1px solid #cbb4ca;font-size:12px}.cnRemainingItem{display:flex;align-items:center;justify-content:center;min-height:76px;max-width:140px;padding:5px;background:#fff7ed;border:1px solid #cbb4ca;font-size:15px;text-align:center}.cnRemainingDetail{display:block;min-height:100px;padding:20px;background:#fff7ed;border:1px solid #cbb4ca;font-size:20px;text-align:center}.cnRemainingGacha{display:flex;align-items:center;justify-content:center;min-height:64px;max-width:440px;padding:12px;background:#fff7ed;border:1px solid #cbb4ca;font-size:20px;text-align:center}#popupArea .popupShop #shopPopMain .shopCurrencyRow.cnRemainingFeeRow>.shopCurrencyIcon{flex:1 1 auto;width:auto;height:auto;min-width:0}#popupArea .popupShop #shopPopMain .shopCurrencyRow.cnRemainingFeeRow>.shopCurrencyIcon>.cnRemainingFee{max-width:100%;text-align:left}#popupArea .popupShop #shopPopMain .shopCurrencyRow.cnRemainingFeeRow>.pointFrame{flex:0 0 80px}#popupArea .popupShop #shopPopMain .itemPopMiniWrap .useCost.shopCurrencyRow.cnRemainingFeeRow{width:360px}';document.head.appendChild(n);}
 function restore(img){var s=img.__cnRemainingState;if(!s||!s.node)return;s.node.remove();s.node=null;if(s.row&&!s.rowHadClass)s.row.classList.remove("cnRemainingFeeRow");if(s.style===null)img.removeAttribute('style');else img.setAttribute('style',s.style);refresh(img);}
 function fail(img){var rule=rules[path(img)];if(!rule||!img.isConnected)return;var text=label(img,rule);if(!text)return;
  var s=img.__cnRemainingState;if(s&&s.node&&s.path!==path(img)){restore(img);s=null;img.__cnRemainingState=null;}if(s&&s.node)return;
  s=img.__cnRemainingState={style:img.getAttribute('style'),node:null,path:path(img)};
  if(rule.kind==='fee'){s.row=img.closest('.shopCurrencyRow');if(s.row){s.rowHadClass=s.row.classList.contains('cnRemainingFeeRow');s.row.classList.add('cnRemainingFeeRow');}}
  style();var n=document.createElement('span');n.className='cnRemainingLabel cnRemaining'+rule.kind.charAt(0).toUpperCase()+rule.kind.slice(1);n.textContent=text;n.setAttribute('role','text');n.setAttribute('data-missing-path',path(img));s.node=n;
  img.parentNode.insertBefore(n,img.nextSibling);img.style.display='none';refresh(img);
 }
 function scan(root){if(!root)return;var nodes=[];if(root.tagName==='IMG')nodes.push(root);if(root.querySelectorAll)nodes=nodes.concat([].slice.call(root.querySelectorAll('img')));for(var i=0;i<nodes.length;i++){var img=nodes[i];if(img.__cnRemainingState&&img.__cnRemainingState.node&&(!rules[path(img)]||img.__cnRemainingState.path!==path(img)))restore(img);if(rules[path(img)]&&img.complete&&img.naturalWidth===0&&img.getAttribute('src'))fail(img);}}
 document.addEventListener('error',function(e){if(e.target&&e.target.tagName==='IMG')fail(e.target);},true);
 document.addEventListener('load',function(e){if(e.target&&e.target.tagName==='IMG'&&e.target.naturalWidth>0)restore(e.target);},true);
 var pending=false;function later(){if(pending)return;pending=true;setTimeout(function(){pending=false;scan(document);},0);}
 var observer=new MutationObserver(function(changes){for(var i=0;i<changes.length;i++)if(changes[i].type==='childList'||changes[i].attributeName==='src'){later();break;}});observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});
 window.__cnRemainingDisplay={notice:function(root,subject,refresh){root.__cnRemainingNotice={subject:subject,refresh:refresh};scan(root);},scan:scan};
 scan(document);
})();`;
}

export function applyRemainingDisplayTransform(relPath: string, text: string): string {
  if (!handlesRemainingDisplay(relPath)) return text;
  const h = sha256Hex(Buffer.from(text, 'utf8'));
  if (
    relPath === 'template/shop/ShopTop.html' &&
    (h === 'c6b54d765070528d5e0bf4c2a09dfccf93b9ce87a3cbce3be970a448185b98b4' ||
      h === 'bc4c64e0505abc3d4899b09dc4c6c32bed63f82598471f7bfaecf181b60034e0')
  ) {
    return text
      .split('<img src="<%= costImage %>" class="costIcon">')
      .join('<img data-cn-missing-label="<%= _.escape(model.needItemMaster && model.needItemMaster.name || "") %>" src="<%= costImage %>" class="costIcon">');
  }
  if (
    relPath === 'template/item/ItemImgParts.html' &&
    h === 'ce19aa2d63905d036481db2b4db9f59e15eed159899cc2f69a24bff10caaec00'
  ) {
    return text
      .split('<img class="commonItemImg" src="<%= model.imagePath %>">')
      .join('<img class="commonItemImg" data-cn-missing-label="<%- model.name || \'\' %>" src="<%= model.imagePath %>">');
  }
  if (
    relPath === 'template/event/EventWalpurgis/QuestResultSubBoss.html' &&
    h === '1620fc9139d2045001dddfbe75f52d145988085b1418d9e6125295a53900633e'
  ) {
    return text
      .split(
        '<% } else { %>\n\t\t\t\t\t\t\t<img src="/magica/resource/image_web/event/eventWalpurgis/result/_number/y_num_<%= val %>.png" class="rewardBeforeNumImg">'
      )
      .join(
        '<% } else if(val === ".") { %><span class="rewardBeforeNumImg cnRemainingDpDot" style="display:inline-block;color:#e7c85f;font-size:26px;line-height:1;text-align:center;vertical-align:baseline" aria-label=".">.</span><% } else { %>\n\t\t\t\t\t\t\t<img src="/magica/resource/image_web/event/eventWalpurgis/result/_number/y_num_<%= val %>.png" class="rewardBeforeNumImg">'
      )
      .split(
        '<% } else { %>\n\t\t\t\t\t\t\t<img src="/magica/resource/image_web/event/eventWalpurgis/result/_number/y_num_<%= val %>.png" class="rewardAfterNumImg">'
      )
      .join(
        '<% } else if(val === ".") { %><span class="rewardAfterNumImg cnRemainingDpDot" style="display:inline-block;color:#e7c85f;font-size:26px;line-height:1;text-align:center;vertical-align:baseline" aria-label=".">.</span><% } else { %>\n\t\t\t\t\t\t\t<img src="/magica/resource/image_web/event/eventWalpurgis/result/_number/y_num_<%= val %>.png" class="rewardAfterNumImg">'
      );
  }
  if (
    relPath === 'js/view/system/AnnounceView.js' &&
    h === 'c57483ec4716d0727c5b94ebea577f49bb2ea085e6275d8d1c9f90169151f888'
  ) {
    return text
      .split('h.getElementsByClassName("newsTextField")[0].innerHTML=c+a.text;')
      .join(
        'h.getElementsByClassName("newsTextField")[0].innerHTML=c+a.text;window.__cnRemainingDisplay&&window.__cnRemainingDisplay.notice(h,a.subject,function(){b.scrollRefresh("scrollTextWrap","newsField",!0)});'
      );
  }
  return text;
}

export function isKnownTruncatedImage(relPath: string, bytes: Buffer): boolean {
  if (relPath !== 'resource/image_web/announce/announce_event_11985.png') return false;
  return (
    bytes.length === 59984 &&
    sha256Hex(bytes) === '7c6d3c291f0c64ee215e78e3fd7482c761b23c002cff1c0d1561b88a0273f6ed'
  );
}

export function repairArrowImage(
  relPath: string,
  original: Buffer,
  loadCanonical: () => Buffer | null
): Buffer {
  if (relPath !== 'resource/image_web/page/quest/secondPartLast/efe_change02.png') return original;
  if (
    original.length !== 6552 ||
    sha256Hex(original) !== '27dfa809bea88ee9d36759e96d6a3c81b24558a55384b406d468b1d2989b60dc'
  ) {
    return original;
  }
  const canonical = loadCanonical();
  if (
    !canonical ||
    canonical.length !== 1907 ||
    sha256Hex(canonical) !== 'c38ff14dfd2f052d227a68be1210f751a8e110ad46b6740e5fcb41e3967fc21c'
  ) {
    return original;
  }
  return canonical;
}
