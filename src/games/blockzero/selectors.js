// Keep form submission, labels and existing change handlers on the select.
// The visible controls are segments for binary choices and a top-layer list
// for longer lists. A popover can extend beyond the clipped results panel.
export const selectorStyle = `
.bz-choice{display:flex;align-items:stretch;gap:3px;padding:3px;min-width:0;max-width:100%;border:1px solid #93d9e539;background:linear-gradient(125deg,#213843ac,#07141dec);border-radius:0;backdrop-filter:blur(14px)}
.bz-choice button.bz-option,.bz-options button.bz-option{display:flex;align-items:center;justify-content:center;min-width:0;flex:1;min-height:32px;font:600 1em/1.15 Arial,sans-serif;color:#d1e0e4;background:transparent;padding:.47em .6em;cursor:pointer;border:1px solid transparent;border-radius:0;overflow-wrap:anywhere}
.bz-choice button.bz-option[aria-haspopup]{justify-content:space-between;text-align:left;gap:.42em}
.bz-choice [aria-haspopup]:after{content:"";width:.42em;height:.42em;border:solid #69ebda;border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg);flex:none}
.bz-choice button.bz-option[aria-pressed=true],.bz-options button.bz-option[aria-selected=true]{background:#1a4b50;color:#89fff0;border-color:#64e9d767}
.bz-choice button.bz-option:enabled:hover,.bz-options button.bz-option:hover{background:#34717c66}
.bz-choice button.bz-option:focus-visible,.bz-options button.bz-option:focus-visible{outline:2px solid #ffc06b;outline-offset:-1px}
.bz-choice button.bz-option:disabled{cursor:default;opacity:.78}
.bz-options{position:fixed;inset:auto;box-sizing:border-box;color:#fff;max-height:min(42vh,330px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;background:#08151ef5;border:1px solid #73dcd77a;box-shadow:0 14px 42px #0009;border-radius:0;padding:5px;margin:0;backdrop-filter:blur(16px)}
.bz-options button.bz-option{width:100%;justify-content:flex-start;text-align:left;margin:2px 0}
.bz-choice button.bz-option[hidden],.bz-options button.bz-option[hidden],.bz-choice+select[hidden]{display:none!important}
`;

export function styleSelectors(root) {
  const sync = [];
  for (const field of root.querySelectorAll("select")) {
    const doc=field.ownerDocument;
    if (!doc.defaultView.HTMLElement.prototype.showPopover) continue;
    const label=field.getAttribute("aria-label") || field.labels?.[0]?.firstChild?.textContent || "";
    const group=doc.createElement("span"), items=[...field.options];
    group.className="bz-choice";
    group.setAttribute("role","group");
    group.setAttribute("aria-label",label);
    field.before(group);
    field.hidden=true;
    function button(parent,text,run) {
      const b=doc.createElement("button");
      b.className="bz-option"; b.type="button"; b.textContent=text;
      b.onclick=e=>{ e.preventDefault(); e.stopPropagation(); run(); };
      parent.append(b);
      return b;
    }
    function choose(option) {
      if (field.disabled || option.hidden || option.disabled) return;
      field.value=option.value;
      field.dispatchEvent(new Event("change",{bubbles:true}));
      refresh();
    }
    let update;
    if (items.length===2) {
      const buttons=items.map(o=>button(group,o.textContent,()=>choose(o)));
      update=()=>buttons.forEach((b,i)=>{
        const value=String(items[i].selected);
        if (b.getAttribute("aria-pressed")!==value) b.setAttribute("aria-pressed",value);
        if (b.disabled!==field.disabled) b.disabled=field.disabled;
      });
    } else {
      const list=doc.createElement("span");
      list.popover="auto"; list.className="bz-options"; list.setAttribute("role","listbox");
      list.setAttribute("aria-label",label);
      const trigger=button(group,"",()=>{
        if(list.matches(":popover-open")) return list.hidePopover();
        const r=trigger.getBoundingClientRect();
        const width=Math.min(innerWidth-16,Math.max(176,r.width+8));
        list.style.width=width+"px";
        list.style.left=Math.min(innerWidth-width-8,Math.max(8,r.left-4))+"px";
        list.showPopover();
        const height=list.offsetHeight;
        list.style.top=Math.max(6,r.bottom+height+12<innerHeight?r.bottom+6:r.top-height-6)+"px";
        trigger.setAttribute("aria-expanded","true");
        buttons[field.selectedIndex]?.focus();
      });
      trigger.setAttribute("aria-haspopup","listbox");
      trigger.setAttribute("aria-expanded","false");
      list.ontoggle=()=>trigger.setAttribute("aria-expanded",String(list.matches(":popover-open")));
      group.append(list);
      const buttons=items.map(o=>{
        const b=button(list,o.textContent,()=>{ list.hidePopover(); trigger.focus(); choose(o); });
        b.setAttribute("role","option"); b.tabIndex=-1;
        return b;
      });
      list.onkeydown=e=>{
        const visible=buttons.filter(b=>!b.hidden && !b.disabled);
        if (e.key==="Escape" || e.key==="Tab") { list.hidePopover(); trigger.focus(); }
        else if (e.key==="Home") visible[0]?.focus();
        else if (e.key==="End") visible.at(-1)?.focus();
        else if (e.key==="ArrowDown" || e.key==="ArrowUp") {
          const index=visible.indexOf(e.target)+(e.key==="ArrowDown"?1:-1);
          visible[(index+visible.length)%visible.length]?.focus();
        } else return;
        e.stopPropagation(); if (e.key!=="Tab") e.preventDefault();
      };
      update=()=>{
        const title=field.selectedOptions[0]?.textContent??"";
        if (trigger.textContent!==title) {
          trigger.textContent=title;
          trigger.setAttribute("aria-label",label+" · "+title);
        }
        if (trigger.disabled!==field.disabled) trigger.disabled=field.disabled;
        items.forEach((o,i)=>{
          const b=buttons[i], v=String(o.selected);
          if (b.hidden!==o.hidden) b.hidden=o.hidden;
          if (b.disabled!==o.disabled) b.disabled=o.disabled;
          if (b.getAttribute("aria-selected")!==v) b.setAttribute("aria-selected",v);
        });
      };
    }
    sync.push(update);
    field.addEventListener("change",update);
  }
  function refresh() { for (const update of sync) update(); }
  refresh();
  return refresh;
}
