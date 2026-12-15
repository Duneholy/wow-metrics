<script lang="ts">
  import type { User } from '../../shared/types';
  import { request } from './api';
  import Modal from './Modal.svelte';

  let { user, close, saved, confirmSignOut }: { user: User; close: () => void; saved: (profile: User) => void; confirmSignOut: () => void } = $props();
  let nickname = $state('');
  let editedName = $state(false);
  let avatarDraft = $state<string | undefined>();
  let reading = $state(false);
  let saving = $state(false);
  let uploadRevision = 0;
  let error = $state('');
  let displayedName = $derived(editedName ? nickname : user.nickname || user.login);
  let currentAvatar = $derived(avatarDraft ?? user.avatarDataUrl);

  async function pickAvatar(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const revision = ++uploadRevision;
    error = '';
    if (file.size > 20 * 1024 * 1024) {
      reading = false;
      error = 'Choose an image smaller than 20 MB.';
      return;
    }
    reading = true;
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (revision !== uploadRevision) return;
      const size = Math.min(image.naturalWidth, image.naturalHeight);
      if (size === 0) throw new Error('Empty image');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.fillStyle = '#28282b';
      context.fillRect(0, 0, 256, 256);
      context.drawImage(image, (image.naturalWidth - size) / 2, (image.naturalHeight - size) / 2, size, size, 0, 0, 256, 256);
      avatarDraft = canvas.toDataURL('image/jpeg', 0.82);
    } catch {
      if (revision === uploadRevision) error = 'Could not open that image. Try a JPEG, PNG or WebP.';
    } finally {
      URL.revokeObjectURL(url);
      if (revision === uploadRevision) reading = false;
    }
  }

  async function saveProfile(event: SubmitEvent) {
    event.preventDefault();
    if (saving || reading) return;
    saving = true;
    error = '';
    try {
      const updated = await request<User>('/profile', {
        method: 'PATCH', body: JSON.stringify({ nickname: displayedName, avatarDataUrl: avatarDraft }),
      });
      saved(updated);
    } catch (reason) {
      error = reason instanceof Error ? reason.message : 'Could not save your profile.';
    } finally { saving = false; }
  }
</script>

<Modal title="Profile" {close}>
  <form class="form-stack" onsubmit={saveProfile}>
    <div class="profile-picture-row">
      <span class="profile-picture profile-picture-preview" aria-hidden="true">{#if currentAvatar}<img src={currentAvatar} alt="" />{:else}{displayedName.trim().slice(0, 1).toUpperCase() || 'U'}{/if}</span>
      <label class="upload-button">{reading ? 'Preparing image…' : 'Upload avatar'}<input type="file" accept="image/*" disabled={saving} onchange={pickAvatar} /></label>
    </div>
    <label>Nickname<input value={displayedName} maxlength={40} placeholder={user.login} oninput={(event) => { editedName = true; nickname = event.currentTarget.value; }} /></label>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <button class="primary-button" disabled={saving || reading}>{saving ? 'Saving…' : 'Save profile'}</button>
  </form>
  <button class="text-button sign-out" type="button" onclick={confirmSignOut}>Log Out</button>
</Modal>
