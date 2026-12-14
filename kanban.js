(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const groups = ["Order & Administrasi","Persiapan Produksi","PRINTEX","Penjahit","Finishing & Penutupan"];
  const state = { orders: [], stages: [], spks: [], comments: [], loaded: false, busy: false };
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const moneyDate = value => value ? new Date(value + "T00:00:00").toLocaleDateString("id-ID",{day:"2-digit",month:"short",year:"numeric"}) : "Belum ditentukan";
  const dateTime = value => value ? new Date(value).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"}) : "";
  const client = () => window.SpkCloud?.getClient?.();
  const workspace = () => window.SpkCloud?.getWorkspaceId?.();
  const active = () => Boolean(client() && workspace() && window.SpkCloud?.isActive?.());
  const status = message => { const el=$("#kanbanStatus"); if(el) el.textContent=message; };
  // PostgREST returns a single related workflow as an object when the FK is one-to-one,
  // but as an array for one-to-many relations. Support both response shapes.
  const workflowOf = order => {
    const relation = order?.order_workflows;
    return (Array.isArray(relation) ? relation[0] : relation) || {};
  };
  function switchPage() {
    document.body.classList.remove("accessory-mode","delivery-mode","invoice-mode");
    $("#accessoryPage").hidden = true;
    $("#deliveryPage").hidden = true;
    $("#invoicePage").hidden = true;
    $("#kanbanPage").hidden = false;
    document.body.classList.add("kanban-mode");
    document.querySelectorAll(".page-tab").forEach(el => {
      const on = el.id === "kanbanPageTab";
      el.classList.toggle("active",on); el.setAttribute("aria-selected",String(on));
    });
    load().catch(err => status("Gagal memuat Kanban: "+err.message));
    window.scrollTo?.({top:0,behavior:"smooth"});
  }
  function leavePage() {
    document.body.classList.remove("kanban-mode");
    $("#kanbanPage").hidden = true;
    $("#kanbanPageTab").classList.remove("active");
    $("#kanbanPageTab").setAttribute("aria-selected","false");
  }
  async function load() {
    if (!active()) { status("Silakan login dan pilih workspace UNITEE untuk membuka Kanban."); render(); return; }
    status("Memuat data pesanan…");
    const db=client(), wid=workspace();
    const [ordersRes,stagesRes,spksRes,commentsRes] = await Promise.all([
      db.from("orders").select("id,order_no,customer,order_name,order_date,deadline,notes,created_at,order_workflows(current_stage_no,status,assigned_pic,hold_reason),order_spks(spk_id,spk_records(id,spk_no,quantity,customer,order_name,deadline)),order_stage_records(stage_no,status,assigned_pic,notes,approval_by,approved_at)").eq("workspace_id",wid).is("deleted_at",null).order("created_at",{ascending:false}),
      db.from("workflow_stages").select("*").order("stage_no"),
      db.from("spk_records").select("id,spk_no,customer,order_name,quantity,deadline").eq("workspace_id",wid).is("deleted_at",null).order("created_at",{ascending:false}),
      db.from("kanban_card_comments").select("id,order_id,author_id,body,created_at").eq("workspace_id",wid).order("created_at",{ascending:true})
    ]);
    if(ordersRes.error) throw ordersRes.error;
    if(stagesRes.error) throw stagesRes.error;
    if(spksRes.error) throw spksRes.error;
    if(commentsRes.error) throw commentsRes.error;
    state.orders=ordersRes.data||[]; state.stages=stagesRes.data||[]; state.spks=spksRes.data||[]; state.comments=commentsRes.data||[];
    state.loaded=true; render();
    status(state.orders.length+" Order tampil · "+state.orders.reduce((n,o)=>n+(o.order_spks||[]).length,0)+" SPK terhubung.");
  }
  function render() {
    const board=$("#kanbanBoard"); if(!board) return;
    if(!active()){ board.innerHTML='<div class="kanban-empty">Login ke workspace UNITEE untuk melihat pesanan.</div>'; return; }
    board.innerHTML=groups.map(group=>{
      const items=state.orders.filter(o=>{
        const w=workflowOf(o); const stage=state.stages.find(s=>s.stage_no===w?.current_stage_no);
        return (stage?.stage_group||groups[0])===group;
      });
      return '<section class="kanban-column"><header><div><h3>'+esc(group)+'</h3><small>'+items.length+' Order</small></div></header><div class="kanban-cards">'+(items.length?items.map(card).join(""):'<div class="kanban-empty">Belum ada Order</div>')+'</div></section>';
    }).join("");
  }
  function card(o) {
    const w=workflowOf(o), stage=state.stages.find(s=>s.stage_no===w.current_stage_no)||{};
    const spks=o.order_spks||[], qty=spks.reduce((n,x)=>n+Number(x.spk_records?.quantity||0),0);
    const overdue=o.deadline && new Date(o.deadline+"T23:59:59")<new Date() && w.status!=="completed";
    const stageRecord=(o.order_stage_records||[]).find(r=>r.stage_no===w.current_stage_no)||{};
    const next=state.stages.find(s=>s.stage_no===w.current_stage_no+1);
    const needsApproval=Boolean(stage.requires_approval);
    return '<article class="kanban-card" data-id="'+esc(o.id)+'"><div class="kanban-card-top"><strong>'+esc(o.order_no)+'</strong><span class="kanban-pill '+(w.status==="hold"?"hold":w.status==="completed"?"done":"")+'">'+esc(w.status==="hold"?"HOLD":w.status==="completed"?"SELESAI":w.status==="revision"?"REVISI":"AKTIF")+'</span></div><h4>'+esc(o.customer)+'</h4><p class="kanban-order-name">'+esc(o.order_name)+'</p><div class="kanban-meta"><span>'+spks.length+' SPK</span><span>'+qty.toLocaleString("id-ID")+' PCS</span></div><div class="kanban-stage">Tahap '+esc(w.current_stage_no||1)+' / 16 · '+esc(stage.stage_name||"Penerimaan Order")+'</div>'+(needsApproval?'<div class="kanban-approval-needed">PERLU APPROVAL MANUAL</div>':'')+'<div class="kanban-meta"><span>PIC: '+esc(w.assigned_pic||stage.default_pic||"-")+'</span><span class="'+(overdue?"kanban-overdue":"")+'">Deadline: '+esc(moneyDate(o.deadline))+'</span></div>'+(w.status==="hold"?'<p class="kanban-hold-reason">Alasan HOLD: '+esc(w.hold_reason||"Belum dicatat")+'</p>':'')+'<div class="kanban-card-actions"><button class="btn small" data-action="detail" data-id="'+esc(o.id)+'">Detail</button>'+(w.status!=="completed"?(w.status==="hold"?'<button class="btn small primary" data-action="resume" data-id="'+esc(o.id)+'">Lanjutkan</button>':'<button class="btn small" data-action="hold" data-id="'+esc(o.id)+'">HOLD</button>'):'')+(next&&w.status!=="hold"&&w.status!=="completed"?'<button class="btn small primary" data-action="advance" data-id="'+esc(o.id)+'">'+(needsApproval?'Setujui & lanjutkan':'Selesaikan tahap')+'</button>':'')+'</div></article>';
  }
  function openDetail(id) {
    const o=state.orders.find(x=>x.id===id); if(!o)return;
    const w=workflowOf(o);
    const linked=(o.order_spks||[]).map(x=>x.spk_records).filter(Boolean);
    const stages=state.stages.map(s=>{
      const r=(o.order_stage_records||[]).find(x=>x.stage_no===s.stage_no)||{};
      return '<li class="kanban-timeline-item"><span class="kanban-step '+(r.status==="completed"||r.status==="approved"?"done":s.stage_no===w.current_stage_no?"current":"")+'">'+s.stage_no+'</span><div><strong>'+esc(s.stage_name)+'</strong><small>'+esc(r.status||"pending")+' · '+esc(r.assigned_pic||s.default_pic)+'</small>'+(r.approval_by?'<p class="kanban-approval-record">Disetujui manual · '+esc(dateTime(r.approved_at))+'<br><span>ID akun: '+esc(r.approval_by)+'</span></p>':'')+(r.notes?'<p class="kanban-stage-note">Catatan: '+esc(r.notes)+'</p>':'')+'</div></li>';
    }).join("");
    const comments=state.comments.filter(x=>x.order_id===id);
    $("#kanbanDetailContent").innerHTML='<div class="kanban-detail-head"><div><small>'+esc(o.order_no)+'</small><h2>'+esc(o.customer)+'</h2><p>'+esc(o.order_name)+'</p></div><button class="btn small" id="closeKanbanDetail">Tutup</button></div><div class="kanban-detail-grid"><div><span>Tanggal Order</span><strong>'+esc(moneyDate(o.order_date))+'</strong></div><div><span>Deadline</span><strong>'+esc(moneyDate(o.deadline))+'</strong></div><div><span>PIC aktif</span><strong>'+esc(w.assigned_pic||"-")+'</strong></div><div><span>Status</span><strong>'+esc(w.status||"active")+'</strong></div></div><h3>Komentar & Persetujuan</h3><p class="kanban-comments-hint">Semua anggota workspace dapat memberi catatan, meminta revisi, atau menuliskan persetujuan. Tulis APPROVED secara jelas saat menyetujui.</p><div class="kanban-comments-list">'+(comments.length?comments.map(x=>'<article class="kanban-comment"><div><strong>Akun '+esc(String(x.author_id).slice(0,8))+'</strong><time>'+esc(dateTime(x.created_at))+'</time></div><p>'+esc(x.body)+'</p></article>').join(""):'<p class="kanban-comments-empty">Belum ada komentar. Jadilah yang pertama memberi catatan.</p>')+'</div><form id="kanbanCommentForm" data-order-id="'+esc(id)+'" class="kanban-comment-form"><label for="kanbanCommentInput">Tulis komentar / persetujuan</label><textarea id="kanbanCommentInput" maxlength="3000" rows="3" required placeholder="Contoh: APPROVED – desain sudah sesuai dan siap dilanjutkan."></textarea><button class="btn primary" type="submit">Kirim komentar</button></form><h3>SPK dalam Order</h3><ul class="kanban-spk-list">'+(linked.length?linked.map(s=>'<li><strong>'+esc(s.spk_no)+'</strong><span>'+esc(s.customer)+' · '+esc(s.quantity)+' PCS</span></li>').join(""):'<li>Belum ada SPK terhubung.</li>')+'</ul><h3>Perjalanan 16 Tahap</h3><ol class="kanban-timeline">'+stages+'</ol>';
    $("#kanbanCommentForm").addEventListener("submit",postComment);
    $("#kanbanDetail").hidden=false;
    $("#closeKanbanDetail").addEventListener("click",()=>$("#kanbanDetail").hidden=true);
  }
  async function postComment(event) {
    event.preventDefault();
    const form=event.currentTarget, id=form.dataset.orderId, input=form.querySelector("textarea"), body=input.value.trim();
    if(!body)return;
    const db=client(), {data:{user},error:userError}=await db.auth.getUser();
    if(userError)throw userError;
    if(!user)throw new Error("Silakan login kembali.");
    if(!state.orders.some(x=>x.id===id))throw new Error("Order tidak ditemukan.");
    const button=form.querySelector('button[type="submit"]'); button.disabled=true;
    try {
      const {error}=await db.from("kanban_card_comments").insert({workspace_id:workspace(),order_id:id,author_id:user.id,body});
      if(error)throw error;
      await load(); openDetail(id);
    } finally { button.disabled=false; }
  }
  async function advance(id) {
    const o=state.orders.find(x=>x.id===id), w=workflowOf(o); if(!o||!w.current_stage_no)return;
    const current=state.stages.find(s=>s.stage_no===w.current_stage_no);
    if(!current)return;
    if(current.requires_approval) {
      const latestApproval=[...state.comments].filter(x=>x.order_id===id).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))[0];
      if(!latestApproval || !/^APPROVED\\b/i.test(latestApproval.body.trim())) {
        alert('Tahap ini menunggu komentar persetujuan. Buka Detail kartu lalu tulis komentar yang diawali kata APPROVED.');
        openDetail(id); return;
      }
      const confirmed=confirm('Komentar APPROVED sudah tercatat pada kartu ini. Lanjutkan ke tahap berikutnya?');
      if(!confirmed)return;
    }
    const note=prompt('Catatan penyelesaian tahap "'+current.stage_name+'":',current.requires_approval?'Disetujui melalui komentar kartu':'Diselesaikan');
    if(note===null)return;
    const {error}=await client().rpc("kanban_advance_order",{
      p_order_id:id,p_note:note,p_approved:Boolean(current.requires_approval)
    });
    if(error)throw error;
    await load();
  }
  async function hold(id,resume=false) {
    const reason=resume?"":prompt("Tuliskan alasan HOLD:","");
    if(reason===null)return;
    if(!resume&&!reason.trim()) { alert("Alasan HOLD wajib diisi."); return; }
    const {error}=await client().rpc("kanban_set_hold",{
      p_order_id:id,p_hold:!resume,p_reason:reason
    });
    if(error)throw error;
    await load();
  }
  async function createOrder(event) {
    event.preventDefault(); if(!active())return;
    const form=event.currentTarget, selected=[...form.querySelectorAll('input[name="spk"]:checked')].map(x=>x.value);
    if(!selected.length){alert("Pilih minimal satu SPK untuk Order ini.");return;}
    const btn=form.querySelector("button[type=submit]");btn.disabled=true;
    try{
      const db=client(), wid=workspace();
      const {data:existing,error:readErr}=await db.from("orders").select("order_no").eq("workspace_id",wid).order("created_at",{ascending:false}).limit(1);
      if(readErr)throw readErr;
      const seq=(Number((existing?.[0]?.order_no||"").match(/(\d+)$/)?.[1])||0)+1;
      const orderNo="ORD-"+String(seq).padStart(5,"0");
      const spks=state.spks.filter(s=>selected.includes(s.id));
      const customer=form.customer.value.trim(), name=form.order_name.value.trim();
      const {data,error}=await db.from("orders").insert({workspace_id:wid,order_no:orderNo,customer,order_name:name,order_date:form.order_date.value||null,deadline:form.deadline.value||null,notes:form.notes.value||""}).select("id").single();
      if(error)throw error;
      const {error:linkErr}=await db.from("order_spks").insert(selected.map(spk_id=>({order_id:data.id,spk_id})));
      if(linkErr)throw linkErr;
      form.reset();$("#kanbanCreate").hidden=true;await load();status("Order "+orderNo+" berhasil dibuat.");
    }catch(err){alert("Order belum berhasil dibuat: "+err.message);}
    finally{btn.disabled=false;}
  }
  function showCreate() {
    const unlinked=state.spks.filter(s=>!state.orders.some(o=>(o.order_spks||[]).some(x=>x.spk_id===s.id)));
    $("#kanbanSpkOptions").innerHTML=unlinked.map(s=>'<label class="kanban-spk-option"><input type="checkbox" name="spk" value="'+esc(s.id)+'"><span><strong>'+esc(s.spk_no)+'</strong><small>'+esc(s.customer)+' · '+esc(s.quantity)+' PCS · '+esc(s.order_name)+'</small></span></label>').join("")||'<p>Semua SPK aktif sudah terhubung atau belum ada SPK.</p>';
    $("#kanbanCreate").hidden=false;
  }
  function bind() {
    $("#kanbanPageTab")?.addEventListener("click",switchPage);
    $("#pageNav")?.addEventListener("click",e=>{if(!e.target.closest("#kanbanPageTab"))leavePage();});
    $("#kanbanRefreshBtn")?.addEventListener("click",()=>load().catch(e=>status(e.message)));
    $("#kanbanNewOrderBtn")?.addEventListener("click",showCreate);
    $("#kanbanCancelCreate")?.addEventListener("click",()=>$("#kanbanCreate").hidden=true);
    $("#kanbanCreateForm")?.addEventListener("submit",createOrder);
    $("#kanbanBoard")?.addEventListener("click",async e=>{
      const b=e.target.closest("button[data-action]");if(!b)return;
      try{b.disabled=true;const id=b.dataset.id; if(b.dataset.action==="detail")openDetail(id); if(b.dataset.action==="advance")await advance(id);if(b.dataset.action==="hold")await hold(id);if(b.dataset.action==="resume")await hold(id,true);}
      catch(err){alert("Aksi belum berhasil: "+err.message);load().catch(()=>{});}
      finally{b.disabled=false;}
    });
    window.addEventListener("spkcloud:loaded",()=>{if(document.body.classList.contains("kanban-mode"))load().catch(e=>status(e.message));});
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",bind,{once:true});else bind();
})();