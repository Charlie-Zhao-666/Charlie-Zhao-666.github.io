// Shared, state-preserving language entry in each laboratory header.
export function paintLabLanguage(container,language){
 const header=container.querySelector('header');if(!header)return;
 let button=header.querySelector('.lab-language-switch');
 if(!button){
  button=document.createElement('button');button.type='button';button.className='lab-language-switch';
  button.addEventListener('click',event=>{event.stopPropagation();document.dispatchEvent(new CustomEvent('site-language-change',{detail:button.dataset.language}));});
  header.append(button);
 }
 const zh=language==='zh';button.textContent=zh?'EN':'中文';button.dataset.language=zh?'en':'zh';
 button.setAttribute('aria-label',zh?'Switch to English':'切换为中文');button.title=zh?'切换为英文':'Switch to Chinese';
}
