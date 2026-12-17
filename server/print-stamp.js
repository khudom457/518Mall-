// Cambodia time is embedded in the page pixels so PDF readers and printer drivers keep it.
const printClock=new Intl.DateTimeFormat('en-GB',{
 timeZone:'Asia/Phnom_Penh',day:'2-digit',month:'2-digit',year:'numeric',
 hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
});
function stampedPage(source,when,language,font){
 const page=document.createElement('canvas');
 page.width=source.width;page.height=source.height;
 const ctx=page.getContext('2d'),footer=Math.round(page.width*.044);
 const scale=(page.height-footer)/page.height,width=Math.round(page.width*scale);
 ctx.fillStyle='#fff';ctx.fillRect(0,0,page.width,page.height);
 ctx.drawImage(source,(page.width-width)/2,0,width,page.height-footer);
 ctx.fillStyle='#222';ctx.textAlign='center';ctx.textBaseline='middle';
 const size=Math.round(page.width*.022);ctx.font=font?font(size,false):size+'px ShopKhmer, sans-serif';
 const label={km:'ថ្ងៃ និងម៉ោងព្រីន',en:'Print date and time',zh:'打印日期和时间'}[language]||'Print date and time';
 ctx.fillText(label+'  '+printClock.format(when)+'  (UTC+7)',page.width/2,page.height-footer/2,page.width*.96);
 return page;
}
