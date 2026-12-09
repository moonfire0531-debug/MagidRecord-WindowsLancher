# SPDX-License-Identifier: GPL-3.0-only
from pathlib import Path
import sys, json, tempfile, zipfile, hashlib
out=Path(sys.argv[1]); source=Path(sys.argv[2])
with tempfile.TemporaryDirectory(dir=out) as d:
    with zipfile.ZipFile(source/'offline/save-editor/core.zip') as z:z.extractall(d)
    sys.path.insert(0,d)
    from magiasave.archive import SlotArchive
    from magiasave import slot,protocol,jsjson,zipfmt
    from magiasave.server import Session,Handler
    raw=(out/'won.json').read_text('utf-8');p=json.loads(raw);a=SlotArchive();a.manifest={'template':'full','label':'Rewind QA'};a.head_ns='off3_full_head'
    rev=int((out/'revision.txt').read_text());parts=slot.split_parts(raw,rev,limit=protocol.MAX_PARTS);head=slot.build_head('a',rev,parts,jsjson.utf8_len(raw)); ents,*_=a._emit(head,parts,raw,'Rewind QA',{'calendar':None,'draft':None})
    src=out/'won.zip';src.write_bytes(zipfmt.build_zip(ents));orig=hashlib.sha256(src.read_bytes()).hexdigest()
    h=Handler.__new__(Handler);h.session=Session(str(src)); assert h.session.editor.profile==p
    ans=h.api_edit({'ops':[{'op':'story.battle','questBattleId':1014013,'sectionId':101401,'cleared':False}]}); assert ans.get('ok') and not ans.get('noop'),ans
    dst=out/'after-editor.zip';ans=h.api_save({'path':str(dst),'label':'replay test'});assert ans.get('ok'),ans
    arc=SlotArchive.load(str(dst));post=arc.profile
    rid=lambda v:[q for q in v['state']['userQuestBattleList'] if 1014011<=q['questBattleId']<=1014015]
    assert len(rid(post))==5 and all(q['cleared']==(q['questBattleId']!=1014013) for q in rid(post))
    assert post['battleReceipts']==p['battleReceipts'] and post['state']['userItemList']==p['state']['userItemList']
    assert orig==hashlib.sha256(src.read_bytes()).hexdigest()
    (out/'edited.json').write_text(arc.profile_text,'utf-8')
    with zipfile.ZipFile(dst) as exported:
        disk={n[6:-5]:exported.read(n).decode('utf8') for n in exported.namelist() if n.startswith('state/') and n.endswith('.json')}
        (out/'edited-disk.json').write_text(json.dumps(disk,ensure_ascii=False),'utf8')
    print('core edit/save/reopen succeeded, 5 rows, original ZIP and reward receipts intact')
