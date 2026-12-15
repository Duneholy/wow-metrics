<script lang="ts">
  import type { User } from '../../shared/types';
  import { getApiToken, request } from './api';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';

  type EditableField = 'nickname' | 'phoneNumber' | 'email';
  type ProfileChange = Partial<Pick<User, EditableField | 'avatarDataUrl'>>;
  const contacts = [
    { field: 'phoneNumber', label: 'Phone number', icon: 'phone' },
    { field: 'email', label: 'Email', icon: 'mail' },
  ] as const;

  let { user, close, saved, confirmSignOut }: { user: User; close: () => void; saved: (profile: User) => void; confirmSignOut: () => void } = $props();
  let field = $state<EditableField | null>(null);
  let draft = $state('');
  let confirmingNickname = $state(false);
  let preparing = $state(false);
  let saving = $state(false);
  let editorError = $state('');
  let avatarError = $state('');
  let displayedName = $derived(user.nickname || user.login);

  function edit(next: EditableField) {
    draft = next === 'nickname' ? displayedName : user[next] ?? '';
    editorError = '';
    confirmingNickname = false;
    field = next;
  }

  async function updateProfile(changes: ProfileChange) {
    const session = getApiToken();
    saving = true;
    try {
      const updated = await request<User>('/profile', { method: 'PATCH', body: JSON.stringify(changes) });
      if (getApiToken() === session) saved(updated);
    } finally { saving = false; }
  }

  async function pickAvatar(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || preparing || saving) return;
    avatarError = '';
    if (file.size > 20 * 1024 * 1024) {
      avatarError = 'Choose an image smaller than 20 MB.';
      return;
    }

    const session = getApiToken();
    const url = URL.createObjectURL(file);
    preparing = true;
    let avatarDataUrl: string;
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const size = Math.min(image.naturalWidth, image.naturalHeight);
      if (size === 0) throw new Error('Empty image');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.fillStyle = '#28282b';
      context.fillRect(0, 0, 256, 256);
      context.drawImage(image, (image.naturalWidth - size) / 2, (image.naturalHeight - size) / 2, size, size, 0, 0, 256, 256);
      avatarDataUrl = canvas.toDataURL('image/jpeg', 0.82);
    } catch {
      avatarError = 'Could not open that image. Try a JPEG, PNG or WebP.';
      return;
    } finally {
      URL.revokeObjectURL(url);
      preparing = false;
    }

    if (getApiToken() !== session) return;
    try {
      await updateProfile({ avatarDataUrl });
    } catch (reason) {
      avatarError = reason instanceof Error ? reason.message : 'Could not save your photo.';
    }
  }

  function cancelEdit() {
    field = null;
    confirmingNickname = false;
  }

  function returnToNickname() {
    editorError = '';
    confirmingNickname = false;
  }

  async function saveField(changes: ProfileChange) {
    if (saving) return;
    editorError = '';
    try {
      await updateProfile(changes);
      cancelEdit();
    } catch (reason) {
      editorError = reason instanceof Error ? reason.message : 'Could not save your changes.';
    }
  }

  function submitEdit(event: SubmitEvent) {
    event.preventDefault();
    const value = draft.trim();
    if (field === 'nickname') {
      if (value === displayedName || (!value && !user.nickname)) cancelEdit();
      else confirmingNickname = true;
    } else if (field) {
      void saveField({ [field]: value || null });
    }
  }
</script>

<Modal title="Profile" {close}>
  <div class="profile-identity">
    <label class="profile-upload" aria-busy={preparing || saving && !field}>
      <span class="profile-picture profile-picture-preview" aria-hidden="true">
        {#if user.avatarDataUrl}<img src={user.avatarDataUrl} alt="" />{:else}{displayedName.slice(0, 1).toUpperCase() || 'U'}{/if}
      </span>
      <span class="avatar-pencil"><Icon name="edit" /></span>
      <input type="file" accept="image/*" aria-label="Change profile photo" disabled={preparing || saving} onchange={pickAvatar} />
    </label>
    {#if preparing || saving && !field}<p class="muted" role="status">Updating photo…</p>{/if}
    {#if avatarError}<p class="error" role="alert">{avatarError}</p>{/if}
    <div class="profile-name">
      <strong>{displayedName}</strong>
      <button class="icon-button nickname-pencil" type="button" aria-label="Edit nickname" aria-haspopup="dialog"
        disabled={saving || preparing} onclick={() => edit('nickname')}><Icon name="edit" /></button>
    </div>
  </div>

  <ul class="profile-contacts">
    {#each contacts as contact (contact.field)}
      <li><button type="button" aria-haspopup="dialog" disabled={saving || preparing} onclick={() => edit(contact.field)}>
        <span class="contact-icon"><Icon name={contact.icon} /></span>
        <span class="contact-details"><small>{contact.label}</small><strong class:muted={!user[contact.field]}>{user[contact.field] || 'Add ' + contact.label.toLowerCase()}</strong></span>
        <span class="contact-next"><Icon name="next" /></span>
      </button></li>
    {/each}
  </ul>

  <button class="profile-logout" type="button" aria-haspopup="dialog" disabled={saving || preparing} onclick={confirmSignOut}><Icon name="logout" /> Log Out</button>
</Modal>

{#if field === 'nickname' && confirmingNickname}
  <Modal title="Confirm new nickname" close={returnToNickname}>
    <p class="nickname-confirmation">Use <strong>{draft.trim() || user.login}</strong> as your nickname?</p>
    {#if editorError}<p class="error" role="alert">{editorError}</p>{/if}
    <div class="confirmation-actions">
      <button class="secondary-button" type="button" disabled={saving} onclick={returnToNickname}>Back</button>
      <button class="primary-button" type="button" disabled={saving} onclick={() => saveField({ nickname: draft.trim() })}>{saving ? 'Saving…' : 'Confirm'}</button>
    </div>
  </Modal>
{:else if field}
  {@const label = field === 'nickname' ? 'Nickname' : field === 'email' ? 'Email' : 'Phone number'}
  <Modal title={`Edit ${label.toLowerCase()}`} close={cancelEdit}>
    <form class="form-stack" onsubmit={submitEdit}>
      <label>{label}
        <!-- svelte-ignore a11y_autofocus (The user explicitly opened this field editor.) -->
        <input bind:value={draft} type={field === 'email' ? 'email' : field === 'phoneNumber' ? 'tel' : 'text'}
          autocomplete={field === 'nickname' ? 'nickname' : field === 'email' ? 'email' : 'tel'}
          maxlength={field === 'nickname' ? 40 : field === 'email' ? 254 : 32} disabled={saving} autofocus />
      </label>
      {#if editorError}<p class="error" role="alert">{editorError}</p>{/if}
      <div class="profile-editor-actions">
        <button class="secondary-button" type="button" disabled={saving} onclick={cancelEdit}>Cancel</button>
        <button class="primary-button" disabled={saving}>{saving ? 'Saving…' : field === 'nickname' ? 'Continue' : 'Save'}</button>
      </div>
    </form>
  </Modal>
{/if}
