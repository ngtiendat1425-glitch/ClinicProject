package vn.antam.clinic;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.*;

/** Fixed HS256/issuer/audience; server session hashes also allow immediate revocation. */
@Component
public class JwtTokens {
    private final byte[] key;
    private final JsonStore json;
    private static final Base64.Encoder ENCODER=Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder DECODER=Base64.getUrlDecoder();
    public JwtTokens(JsonStore json,Environment env,@Value("${clinic.jwt-secret:}") String secret) {
        this.json=json;
        if (secret.isBlank()) {
            if (Arrays.asList(env.getActiveProfiles()).contains("prod")) throw new IllegalArgumentException("CLINIC_JWT_SECRET is required in production");
            key=new byte[32]; new SecureRandom().nextBytes(key);
        } else {
            key=secret.getBytes(StandardCharsets.UTF_8);
            if (key.length<32) throw new IllegalArgumentException("CLINIC_JWT_SECRET must contain at least 32 bytes");
        }
    }
    public String issue(String accountId,String role,long expiresAt) {
        String header=encode(json.write(Map.of("alg","HS256","typ","JWT")));
        String claims=encode(json.write(Map.of("sub",accountId,"role",role,"iss","an-tam-dental","aud","clinic-mobile","iat",Instant.now().getEpochSecond(),"exp",expiresAt/1000,"jti",UUID.randomUUID().toString())));
        String signed=header+"."+claims;
        return signed+"."+ENCODER.encodeToString(sign(signed));
    }
    public String subject(String token) {
        if (token==null || token.length()>2048 || !token.matches("[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+")) return null;
        try {
            String[] parts=token.split("\\.");
            if (!MessageDigest.isEqual(sign(parts[0]+"."+parts[1]),DECODER.decode(parts[2]))) return null;
            Map<String,Object> header=json.read(new String(DECODER.decode(parts[0]),StandardCharsets.UTF_8));
            Map<String,Object> claims=json.read(new String(DECODER.decode(parts[1]),StandardCharsets.UTF_8));
            if (!"HS256".equals(header.get("alg")) || !"JWT".equals(header.get("typ")) || !"an-tam-dental".equals(claims.get("iss")) || !"clinic-mobile".equals(claims.get("aud"))) return null;
            if (!(claims.get("exp") instanceof Number exp) || exp.longValue()<=Instant.now().getEpochSecond()) return null;
            if (!(claims.get("sub") instanceof String sub) || !sub.matches("[a-fA-F0-9-]{36}")) return null;
            return sub;
        } catch (RuntimeException error) { return null; }
    }
    private static String encode(String value) { return ENCODER.encodeToString(value.getBytes(StandardCharsets.UTF_8)); }
    private byte[] sign(String value) {
        try { Mac mac=Mac.getInstance("HmacSHA256"); mac.init(new SecretKeySpec(key,"HmacSHA256")); return mac.doFinal(value.getBytes(StandardCharsets.US_ASCII)); }
        catch (Exception error) { throw new IllegalStateException("JWT signing unavailable",error); }
    }
}
