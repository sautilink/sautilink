export function completePostIdentity({identity,profileLink,time,suggested=false}){
 let slot=identity.querySelector('.post-music-slot');
 if(!slot){slot=document.createElement('div');slot.className='post-music-slot';const meta=document.createElement('div');meta.className='post-music-username';meta.append(profileLink,document.createTextNode(' · '),time);slot.append(meta);identity.append(slot);}
 slot.dataset.suggestedEligible=String(suggested);
 if(suggested){const tag=document.createElement('span');tag.className='post-suggested-label';tag.textContent='Suggested for you';slot.append(tag);}
 slot.classList.toggle('has-three-rows',slot.childElementCount===3);
}
