<script setup>
import { onMounted } from 'vue';
import { useAuthStore } from './stores/Auth.js';
import { renewToken } from './plugins/axios.js';

const authStore = useAuthStore();

onMounted(() => {
  if (authStore.token && authStore.canRenew()) {
    renewToken();
  }
});
</script>

<template>
    <div>
        <router-view />
    </div>
</template>