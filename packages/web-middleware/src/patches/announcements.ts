/* SPDX-License-Identifier: GPL-3.0-only */
/**
 * Migrated from Android CNOfflineAnnouncementHistory.java, CNOfflineAnnouncements.java,
 * CNOfflineTextLocalization.java, and CNOfflineEventBanners.java.
 */
import { sha256Hex } from '../hash';

export interface TextLocalizationMapping {
  bannerText?: Record<string, string>;
  bannerTexts?: Record<string, string>;
  announcements?: Array<{
    id: number;
    match: Record<string, unknown>;
    metadata: Record<string, unknown>;
    replace: { subject: string; text: string };
  }>;
  tutorialTitle?: {
    path: string;
    expectedCount: number;
    find: string;
    replace: string;
  };
}

const TITLES_SCRIPT = `/* Only the three reviewed offline banner surfaces; image success remains untouched. */
(function(){
  if(window.__MAGIA_OFFLINE_DOCUMENT__!==true||window.__cnOfflineBannerTitles)return;
  function plain(value){var t=document.createElement('textarea');t.innerHTML=String(value||'').replace(/<br\\s*\\/?\\s*>/gi,' ').replace(/<[^>]*>/g,'');return t.value.replace(/\\s+/g,' ').trim();}
  var specials={
    '/magica/resource/image_web/banner/announce/banner_0119_m.png':'スタートダッシュガチャ',
    '/magica/resource/image_web/banner/gacha/gachabanner_0730_m.png':'スタートダッシュメモリアガチャ',
    '/magica/resource/image_web/banner/common/banner_purchase_001_1_m.png':'マギアパスポート',
    '/magica/resource/image_web/banner/common/banner_purchase_001_1_a.png':'マギアパスポート',
    '/magica/resource/image_web/banner/announce/banner_0317_m.png':'年末梦幻Magia签'
  };
  function pathname(img){var a=document.createElement('a');a.href=img.getAttribute('src')||'';return a.pathname;}
  function title(img,rows,news){var p=pathname(img),row=null;for(var j=0;j<(rows||[]).length;j++){var x=rows[j];if(p===x.imagePath+'_m.png'||p===x.imagePath+'_s.png'){row=x;break;}}
    if(row&&plain(row.description))return plain(row.description);
    var host=img.parentNode,id=row&&row.announcementId||host&&host.getAttribute('data-newsId');
    for(var j=0;j<(news||[]).length;j++)if(String(news[j].id)===String(id)&&plain(news[j].subject))return plain(news[j].subject);
    return specials[p]||'';
  }
  function bind(img,label,kind,archive){
    if(!label)return;img.alt=label;
    if(img.__cnOfflineBannerAlt)return;img.__cnOfflineBannerAlt=true;
    var keys=['width','height','font-size','text-align','display'],saved=null,alternate=false;
    function putBox(broken){
      if(!saved){saved=keys.map(function(k){return [img.style.getPropertyValue(k),img.style.getPropertyPriority(k)];});}
      if(kind==='Side'){img.style.width='160px';img.style.height='60px';}
      if(kind==='Carousel'){img.style.width='272px';img.style.height='72px';}
      if(broken){img.style.display='inline-block';img.style.fontSize='14px';img.style.textAlign='center';}
    }
    function restore(){if(!saved)return;keys.forEach(function(k,i){if(saved[i][0])img.style.setProperty(k,saved[i][0],saved[i][1]);else img.style.removeProperty(k);});saved=null;}
    function fail(){
      if(archive&&!alternate&&pathname(img)==='/magica/resource/image_web/banner/announce/banner_0426_s.png'){
        alternate=true;putBox(false);img.style.objectFit='contain';img.src=archive;return;
      }
      putBox(true);
    }
    img.addEventListener('error',fail);img.addEventListener('load',function(){
      if(!img.naturalWidth)return;
      if(archive&&pathname(img)===archive){putBox(false);return;}
      if(alternate){img.style.removeProperty('object-fit');alternate=false;}
      restore();
    });
    if(img.complete&&!img.naturalWidth&&img.getAttribute('src'))fail();
  }
  window.__cnOfflineBannerTitles={
    home:function(root,rows){var images=root.querySelectorAll('img.mypageBanner');for(var j=0;j<images.length;j++)bind(images[j],title(images[j],rows,[]),'Carousel');},
    side:function(root,row){var img=root.querySelector('img');if(!img)return;var label=plain(row.description),archive=null;
      if(row.bannerId===513&&row.imagePath==='/magica/resource/image_web/banner/announce/banner_0426'&&row.bannerLink==='#/MissionTop'){
        archive='/magica/resource/image_web/announcement_archive/54d4c33b0c9a42065767ca2d29a1622584fefc7df8693f3f842310ae5c08c6e1.png';
        if(label==='ストーリーミッション')label='剧情任务';
      }bind(img,label,'Side',archive);},
    announce:function(root,rows,news){var images=root.querySelectorAll('#announceBannerArea .pickUpEvent img');for(var j=0;j<images.length;j++)bind(images[j],title(images[j],rows,news),'Announce');}
  };
})();
`;

const PREVIEW_CLICK = `(function(v,env,control){var p=control.getPageJson().cnHistoricalBannerPreview;
if(!p||typeof p.openWallMs!=='number'||!isFinite(p.openWallMs))return;
var row=null,cs=v.model||[],i;for(i=0;i<cs.length;i++){if(cs[i].bannerId===p.bannerId&&cs[i].imagePath===p.imagePath&&cs[i].bannerLink===p.bannerLink){row=cs[i];break;}}
if(!row)return;var imgs=v.el.querySelectorAll('img.mypageBanner.linkBtn');for(i=0;i<imgs.length;i++){var img=imgs[i];
if(img.getAttribute('src')!==row.imagePath+'_m.png'||img.getAttribute('data-href')!==row.bannerLink)continue;
var down=null,moved=false;if(env.cgti==='touchend'){
img.addEventListener('touchstart',function(e){var t=e.changedTouches[0];down=t?[t.clientX,t.clientY]:null;moved=e.touches.length!==1;},true);
img.addEventListener('touchmove',function(e){var t=e.changedTouches[0];if(t&&down&&(Math.abs(t.clientX-down[0])>16||Math.abs(t.clientY-down[1])>16))moved=true;},true);
img.addEventListener('touchcancel',function(){down=null;moved=true;},true);}
img.addEventListener(env.cgti,function(e){if(Date.now()>=p.openWallMs)return;
var node=e.currentTarget,drag=moved;if(env.cgti==='touchend'){var t=e.changedTouches[0];if(!t||!down||Math.abs(t.clientX-down[0])>16||Math.abs(t.clientY-down[1])>16)drag=true;down=null;}
node.classList.remove('linkBtn');setTimeout(function(){node.classList.add('linkBtn');},0);
e.preventDefault();if(drag||env.tutorialId||env.disableLink||env.isScrolled())return;
if(p.noticeId){v.announceOpen({currentTarget:{dataset:{newsid:p.noticeId}},preventDefault:function(){}});}
else{new env.PopupClass({title:'活动预告',content:'本期活动将于 '+p.openAt.slice(0,16)+' 开放。',closeBtnText:'确定'});}
},true);break;}
})(this,a,h);`;

export function applyResilientBannerScript(relPath: string, script: string): string {
  if (!script || script.startsWith('/* CN_OFFLINE_BANNER_TITLES_V2 */')) return script;
  const hash = sha256Hex(Buffer.from(script, 'utf8'));
  let out = script;
  if (
    relPath === 'js/view/user/BannerView.js' &&
    hash === 'a282d29900ee02d60a29e93a553e3ee67aa617dca9cdac1e9868ab45419522b5'
  ) {
    out = out
      .split('this.$el.html(this.template({model:c,currentTime:h.getPageJson().currentTime,addShow:b}))')
      .join(
        "if(h.getPageJson().cnHistoricalOrdinaryActivityOff===true)c=c.filter(function(row){return !/^#\\/?Event(?:SingleRaid|Accomplish|DailyTower|Training|Tower)Top$/.test(String(row.bannerLink||'').trim())});this.$el.html(this.template({model:c,currentTime:h.getPageJson().currentTime,addShow:b}))"
      )
      .split('this.$el.html(this.template({model:c,')
      .join(
        "if(h.getPageJson().cnHistoricalArenaMissionBannerOff===true)c=c.map(function(r){return r.bannerId===25&&r.imagePath==='/magica/resource/image_web/banner/announce/banner_0018'&&r.bannerLink==='#/EventArenaMissionTop'&&!r.announcementId&&!r.outerBannerLink?g.extend({},r,{bannerLink:''}):r});this.$el.html(this.template({model:c,"
      )
      .split('this.bannaerLength=this.el.getElementsByClassName')
      .join(
        'window.__cnOfflineBannerTitles&&window.__cnOfflineBannerTitles.home(this.el,this.model);this.bannaerLength=this.el.getElementsByClassName'
      )
      .split('a.doc.getElementById("sideBigBtns").appendChild(f),c=!0')
      .join(
        'window.__cnOfflineBannerTitles&&window.__cnOfflineBannerTitles.side(f,b),a.doc.getElementById("sideBigBtns").appendChild(f),c=!0'
      )
      .split('return this},bannerTouch:function')
      .join(`${PREVIEW_CLICK}return this},bannerTouch:function`);
  } else if (
    relPath === 'js/view/system/AnnounceView.js' &&
    hash === '5692d3147da283bba87a73904fb1b69e765c4c2d9973a136b9ef18082703c2c6'
  ) {
    out = out
      .split('this.el.style.width="100%"')
      .join(
        'window.__cnOfflineBannerTitles&&window.__cnOfflineBannerTitles.announce(this.el,a,this.model);this.el.style.width="100%"'
      );
  } else {
    return script;
  }
  return `/* CN_OFFLINE_BANNER_TITLES_V2 */\n${TITLES_SCRIPT}\n${out}`;
}

export function applyTutorialTitleLocalization(
  relPath: string,
  script: string,
  mapping: TextLocalizationMapping
): string {
  const patch = mapping.tutorialTitle;
  if (!patch || patch.path !== relPath || patch.expectedCount !== 1 || !patch.find) return script;
  const at = script.indexOf(patch.find);
  if (at < 0 || script.indexOf(patch.find, at + patch.find.length) >= 0) return script;
  return script.slice(0, at) + patch.replace + script.slice(at + patch.find.length);
}

function rowMatches(row: Record<string, unknown>, expected: Record<string, unknown>): boolean {
  for (const [k, v] of Object.entries(expected)) {
    if (!Object.prototype.hasOwnProperty.call(row, k) || row[k] !== v) return false;
  }
  return true;
}

export function mergeEventBanners(
  historical: Array<Record<string, unknown>>,
  installed: Array<Record<string, unknown>>,
  mapping: TextLocalizationMapping
): Array<Record<string, unknown>> {
  const localizedById = new Map<number, Record<string, unknown>>();
  for (const row of installed) {
    if (typeof row.bannerId === 'number') localizedById.set(row.bannerId, row);
  }
  const bannerTexts = mapping.bannerText || mapping.bannerTexts || {};

  return historical.map((srcRow) => {
    const row: Record<string, unknown> = { ...srcRow };
    const old = typeof row.bannerId === 'number' ? localizedById.get(row.bannerId) : undefined;
    if (old) {
      for (const key of ['description', 'bannerText']) {
        const text = typeof old[key] === 'string' ? (old[key] as string) : '';
        if (text.length > 0) row[key] = text;
      }
    }
    if (
      row.bannerId === 1211 &&
      row.imagePath === '/magica/resource/image_web/banner/announce/banner_0738' &&
      row.bannerLink === '#/EventDailyTowerTop'
    ) {
      row.bannerLink = '#/StoryCollection/1212';
    }
    if (typeof row.bannerText === 'string' && Object.prototype.hasOwnProperty.call(bannerTexts, row.bannerText)) {
      row.bannerText = bannerTexts[row.bannerText];
    }
    return row;
  });
}

function announcementDigest(row: Record<string, unknown>): string {
  const subject = typeof row.subject === 'string' ? row.subject : '';
  const text = typeof row.text === 'string' ? row.text : '';
  return sha256Hex(Buffer.from(`${subject}\u0000${text}`, 'utf8'));
}

export function mergeAnnouncementHistory(params: {
  archiveRows: Array<Record<string, unknown>>;
  sourceDigests: Record<string, string>;
  reviewedRows: Array<Record<string, unknown>>;
  installedRows: Array<Record<string, unknown>>;
  mapping: TextLocalizationMapping;
  light: boolean;
}): Array<Record<string, unknown>> {
  const localById = new Map<number, Record<string, unknown>>();
  for (const r of params.installedRows) {
    if (typeof r.id === 'number') localById.set(r.id, r);
  }
  const reviewedById = new Map<number, Record<string, unknown>>();
  for (const r of params.reviewedRows) {
    if (typeof r.id === 'number') reviewedById.set(r.id, r);
  }
  const patchById = new Map<number, NonNullable<TextLocalizationMapping['announcements']>[number]>();
  if (!params.light && Array.isArray(params.mapping.announcements)) {
    for (const p of params.mapping.announcements) {
      patchById.set(p.id, p);
    }
  }

  const seen = new Set<number>();
  const out: Array<Record<string, unknown>> = [];

  const emit = (historyRow: Record<string, unknown>) => {
    const k = Number(historyRow.id);
    if (!Number.isInteger(k) || k < 1) return;
    seen.add(k);
    const own = localById.get(k);
    let row: Record<string, unknown> = { ...historyRow };
    const known = Boolean(own && announcementDigest(own) === (params.sourceDigests[String(k)] || ''));
    const ownText = Boolean(own && typeof own.text === 'string' && own.text.trim().length > 0);
    const ownTitle = Boolean(own && typeof own.subject === 'string' && own.subject.trim().length > 0);

    if (own) {
      if (!ownText || known) {
        for (const [f, val] of Object.entries(own)) {
          if (f !== 'text' && f !== 'subject') row[f] = val;
        }
        if (!known && ownTitle) row.subject = own.subject;
      } else {
        row = { ...own };
      }
    }

    const review = reviewedById.get(k);
    if (review && !(ownText && !known)) {
      if (!(ownTitle && !known) && review.subject !== undefined) row.subject = review.subject;
      if (review.text !== undefined) row.text = review.text;
    }

    if (typeof row.text !== 'string' || !row.text.trim()) return;

    if (params.light) {
      const summary: Record<string, unknown> = {};
      for (const f of ['id', 'displayOs', 'startAt', 'endAt']) {
        if (Object.prototype.hasOwnProperty.call(row, f)) summary[f] = row[f];
      }
      out.push(summary);
      return;
    }

    const startAt = typeof row.startAt === 'string' ? row.startAt : '';
    const chronology = startAt.replace(/[^0-9]/g, '');
    if (chronology.length === 14) {
      row.sortKey = Number(chronology);
    }
    const patch = patchById.get(k);
    if (patch && rowMatches(row, patch.match) && rowMatches(row, patch.metadata)) {
      row.subject = patch.replace.subject;
      row.text = patch.replace.text;
    }
    out.push(row);
  };

  for (const h of params.archiveRows) emit(h);
  for (const [id, r] of localById.entries()) if (!seen.has(id)) emit(r);
  for (const [id, r] of reviewedById.entries()) if (!seen.has(id)) emit(r);

  return out;
}
