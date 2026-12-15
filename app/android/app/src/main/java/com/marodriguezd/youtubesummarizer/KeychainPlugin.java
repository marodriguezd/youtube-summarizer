package com.marodriguezd.youtubesummarizer;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/**
 * Almacén de secretos de la app respaldado por el Android Keystore:
 * una clave AES del Keystore cifra cada valor (AES/GCM) y el resultado
 * vive en un SharedPreferences propio. Sin dependencias extra: solo
 * APIs de plataforma (minSdk 26). Lo usa ui/settings.ts como keychain
 * del SO para la contraseña de NoteGPT y la clave de Gemini.
 */
@CapacitorPlugin(name = "Keychain")
public class KeychainPlugin extends Plugin {

    private static final String STORE = "keychain_secure";
    private static final String KEY_ALIAS = "youtube_summarizer_keychain";
    private static final String TRANSFORM = "AES/GCM/NoPadding";
    private static final int IV_BYTES = 12;

    private SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            return ((KeyStore.SecretKeyEntry) ks.getEntry(KEY_ALIAS, null)).getSecretKey();
        }
        KeyGenerator gen =
                KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(
                new KeyGenParameterSpec.Builder(
                                KEY_ALIAS,
                                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                        .build());
        return gen.generateKey();
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(STORE, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void get(PluginCall call) {
        JSObject ret = new JSObject();
        String stored = prefs().getString(call.getString("key"), null);
        if (stored == null) {
            ret.put("value", JSONObject.NULL);
            call.resolve(ret);
            return;
        }
        try {
            byte[] raw = Base64.decode(stored, Base64.NO_WRAP);
            byte[] iv = new byte[IV_BYTES];
            System.arraycopy(raw, 0, iv, 0, IV_BYTES);
            Cipher cipher = Cipher.getInstance(TRANSFORM);
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, iv));
            byte[] plain = cipher.doFinal(raw, IV_BYTES, raw.length - IV_BYTES);
            ret.put("value", new String(plain, StandardCharsets.UTF_8));
        } catch (Exception e) {
            // Valor ilegible (clave regenerada, datos corruptos): como si no estuviera.
            ret.put("value", JSONObject.NULL);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void set(PluginCall call) {
        try {
            Cipher cipher = Cipher.getInstance(TRANSFORM);
            cipher.init(Cipher.ENCRYPT_MODE, key());
            byte[] iv = cipher.getIV();
            byte[] ct =
                    cipher.doFinal(call.getString("value").getBytes(StandardCharsets.UTF_8));
            byte[] raw = new byte[iv.length + ct.length];
            System.arraycopy(iv, 0, raw, 0, iv.length);
            System.arraycopy(ct, 0, raw, iv.length, ct.length);
            prefs()
                    .edit()
                    .putString(call.getString("key"), Base64.encodeToString(raw, Base64.NO_WRAP))
                    .apply();
            call.resolve();
        } catch (Exception e) {
            call.reject("Keychain set failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void delete(PluginCall call) {
        prefs().edit().remove(call.getString("key")).apply();
        call.resolve();
    }
}
