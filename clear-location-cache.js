
const keys = Object.keys(localStorage);
keys.forEach(key => {
  if (key.startsWith('location_')) {
    localStorage.removeItem(key);
    console.log('Removed:', key);
  }
});

console.log('✅ Location cache cleared!');
console.log('🔄 Refreshing page...');

setTimeout(() => {
  window.location.reload();
}, 1000);
