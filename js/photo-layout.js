// The owner selected B: full original height with a softened side extension.
export function initPhotoLayout(){
 const home=document.querySelector('#home'),stage=document.querySelector('#photoStage');
 // Only the image escapes the reading frame. Keep the approved text geometry.
 home.before(stage);
 document.documentElement.dataset.photoLayout='wide';
 // Earlier comparison links and stored A/C choices no longer select a variant.
 localStorage.setItem('siheng-photo-layout','wide');
}
