// Shared allowlist for local HTTP and static deployment.
export const files={'mark-github.svg':'image/svg+xml','index.html':'text/html','style.css':'text/css','app.js':'text/javascript','browser.js':'text/javascript','processor.js':'text/javascript','engine.js':'text/javascript','panel.wasm':'application/wasm','core.wasm':'application/wasm'}
for(const file of ['host','window','render','abi','editor','trap'])files['web/'+file+'.js']='text/javascript'
