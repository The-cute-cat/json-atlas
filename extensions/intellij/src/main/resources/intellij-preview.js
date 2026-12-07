(() => {
  let name, bytes, offset = 0;
  const decode = text => Uint8Array.from(atob(text), char => char.charCodeAt(0));
  const post = message => window.postMessage(message, '*');
  window.jsonAtlasReceive = {
    theme(value) {
      post({type:'theme', value});
    },
    settings(encoded) {
      post({type:'settings', value:new TextDecoder().decode(decode(encoded))});
    },
    begin(encodedName, size) {
      name = new TextDecoder().decode(decode(encodedName));
      bytes = new Uint8Array(size);
      offset = 0;
    },
    append(chunk) {
      if (!bytes) return;
      const decoded = decode(chunk);
      bytes.set(decoded, offset);
      offset += decoded.length;
    },
    end() {
      if (bytes && offset === bytes.length) post({type:'file', name, bytes:bytes.buffer});
      else this.error('Could not read this local file.');
      bytes = undefined;
    },
    error(text) {
      bytes = undefined;
      post({type:'error', text});
    }
  };
  window.jsonAtlasPreviewHost = {
    theme: '__HOST_THEME__',
    postMessage(event) {
      if (event.type === 'ready') {
        __READY_QUERY__;
      } else if (event.type === 'openSettings') {
        __SETTINGS_QUERY__;
      } else if (event.type === 'copy') {
        const copied = () => post({type:'copied', id:event.id, ok:true});
        const failed = () => post({type:'copied', id:event.id, ok:false});
        __COPY_QUERY__;
      }
    }
  };
})();
