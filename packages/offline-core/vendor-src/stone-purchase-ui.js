/* SPDX-License-Identifier: GPL-3.0-only
 * Original PopupClass chrome, with local free grants instead of the retired
 * storefront. Loaded only by the offline resolver; never calls native billing.
 */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory;
  else root.MagiaOfflineStonePopup={create:function(B,C,command){return factory(root,B,C,command);}};
}(this,function(root,B,C,command){
  'use strict';
  return B.View.extend({
    events:function(){var e={};e[C.cgti+' .offlineStoneBuy']=this.buy;return e;},
    initialize:function(data,nativeFlag){
      if(!root.__MAGIA_OFFLINE_DOCUMENT__||!root.__MAGIA_OFFLINE_SESSION__||!data.offlinePurchase)throw Error('offline_purchase_host_required');
      this.data=data;this.nativeFlag=!!nativeFlag;this.busy=false;this.closed=false;
      var self=this;
      new C.PopupClass({title:'购买魔法石（离线）',content:'',popupType:'typeB',exClass:'purchasePop'},null,null,function(){self.close();});
      C.doc.getElementById('popupArea').getElementsByClassName('popupTextArea')[0].appendChild(this.el);
      this.render();
    },
    render:function(){
      var data=this.data,b=data.offlineStoneBalance;
      var html='<div class="offlineStoneShop"><style>.offlineStoneShop{padding:8px 12px;text-align:center;box-sizing:border-box}.offlineStoneShop .offlineStoneOffers{display:flex;flex-wrap:wrap;justify-content:space-between}.offlineStoneShop .offlineStoneOffer{width:48%;margin:8px 0;padding:10px;box-sizing:border-box}.offlineStoneShop .offlineStoneBuy{display:inline-block;margin-top:8px;min-width:150px}.offlineStoneShop .offlineStoneStatus{min-height:28px;margin-top:6px}.offlineStoneShop .offlineStoneNote{font-size:18px;line-height:1.5}.offlineStoneShop button:disabled{opacity:.5}</style>'+
        '<div class="offlineStoneNote">仅增加当前本地档案的魔法石，不会产生真实扣款。<br>计入付费石余额，可用于付费石限定扭蛋。</div>'+
        '<div class="c_gold">付费 '+b.paid+'　免费 '+b.free+'　合计 '+(b.paid+b.free)+'</div><div class="offlineStoneOffers">';
      data.userCommonMoneyList.forEach(function(o){
        // Local fixed product IDs and integer amounts; no upstream HTML.
        if(!/^offline-stones-\d+$/.test(o.moneyCode)||typeof o.offlineStoneAmount!=='number')throw Error('invalid_local_stone_offer');
        html+='<div class="offlineStoneOffer commonFrame4"><div>魔法石 ×'+o.offlineStoneAmount+'</div><button type="button" class="mb_pink offlineStoneBuy se_decide" data-code="'+o.moneyCode+'"'+(this.busy?' disabled':'')+'>免费购买</button></div>';
      },this);
      html+='</div><div class="offlineStoneStatus c_gold" role="status" aria-live="polite"></div></div>';
      this.$el.html(html);return this;
    },
    status:function(text){this.$('.offlineStoneStatus').text(text);},
    buy:function(event){
      event.preventDefault();if(this.closed||this.busy||C.isScrolled())return;
      var self=this,code=event.currentTarget.getAttribute('data-code');
      if(!this.data.userCommonMoneyList.some(function(x){return x.moneyCode===code;}))return;
      this.busy=true;this.render();this.status('正在保存到本地档案…');
      var request={moneyCode:code,_offlinePurchaseSequence:this.data.offlinePurchaseSequence,_offlineProfileId:this.data.offlineProfileId};
      root.setTimeout(function(){
        if(self.closed)return;
        try{
          var r=root.__MAGIA_OFFLINE_SESSION__.dispatch('POST','/magica/api/offline/money/purchase',request);
          if(r.status!==200||r.body.resultCode!=='success')throw Error(r.body.errorCode||'local_purchase_failed');
          self.data=r.body;C.responseSetStorage(r.body);
          if(C.globalMenuView)C.globalMenuView.itemChangeHandler();
          self.busy=false;self.render();self.status('购买成功，魔法石已到账。本次未扣款。');
        }catch(error){
          self.busy=false;self.render();self.status('本地购买未完成，请重试；不会产生真实扣款。');
        }
      },0);
    },
    // GlobalMenuView retains the previous purchase view and calls removeView
    // before opening it again, even after the popup close callback has run.
    removeView:function(){
      if(this.closed)return;
      if(C.g_popup_instance&&C.g_popup_instance.popupView)C.g_popup_instance.popupView.close();
      this.close();
    },
    close:function(){if(this.closed)return;this.closed=true;if(this.nativeFlag)command.setWebView(false);this.off();this.remove();}
  });
}));
