package accounts

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"
)

var errToken = errors.New("invalid access token")
var errKeys = errors.New("authentication keys unavailable")

type signingKey struct {
	algorithm string
	key       any
}
type verifier struct {
	issuer            string
	client            *http.Client
	mu                sync.Mutex
	keys              map[string]signingKey
	loaded, attempted time.Time
	now               func() time.Time
}
type jwk struct {
	Kid    string   `json:"kid"`
	Alg    string   `json:"alg"`
	Kty    string   `json:"kty"`
	Use    string   `json:"use"`
	KeyOps []string `json:"key_ops"`
	Crv    string   `json:"crv"`
	X      string   `json:"x"`
	Y      string   `json:"y"`
	N      string   `json:"n"`
	E      string   `json:"e"`
}

func decodePart(s string, v any) error {
	b, e := base64.RawURLEncoding.DecodeString(s)
	if e != nil {
		return e
	}
	return json.Unmarshal(b, v)
}
func (v *verifier) verify(ctx context.Context, token string) (string, error) {
	if len(token) > 16384 {
		return "", errToken
	}
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return "", errToken
	}
	var h struct {
		Alg  string   `json:"alg"`
		Kid  string   `json:"kid"`
		Crit []string `json:"crit"`
	}
	if decodePart(parts[0], &h) != nil || !oneOf(h.Alg, "ES256", "RS256") || h.Kid == "" || len(h.Kid) > 200 || len(h.Crit) > 0 {
		return "", errToken
	}
	k, e := v.key(ctx, h.Kid)
	if e != nil {
		return "", e
	}
	if k.algorithm != h.Alg {
		return "", errToken
	}
	sig, e := base64.RawURLEncoding.DecodeString(parts[2])
	if e != nil {
		return "", errToken
	}
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	valid := false
	switch pub := k.key.(type) {
	case *ecdsa.PublicKey:
		if len(sig) == 64 {
			valid = ecdsa.Verify(pub, digest[:], new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:]))
		}
	case *rsa.PublicKey:
		valid = rsa.VerifyPKCS1v15(pub, crypto.SHA256, digest[:], sig) == nil
	}
	if !valid {
		return "", errToken
	}
	var c struct {
		Issuer    string          `json:"iss"`
		Subject   string          `json:"sub"`
		Audience  json.RawMessage `json:"aud"`
		Expires   int64           `json:"exp"`
		NotBefore int64           `json:"nbf"`
		Role      string          `json:"role"`
	}
	if decodePart(parts[1], &c) != nil {
		return "", errToken
	}
	audOK := false
	var aud string
	if json.Unmarshal(c.Audience, &aud) == nil {
		audOK = aud == "authenticated"
	} else {
		var a []string
		if json.Unmarshal(c.Audience, &a) == nil {
			for _, s := range a {
				audOK = audOK || s == "authenticated"
			}
		}
	}
	now := v.now().Unix()
	if c.Issuer != v.issuer || !validUUID(c.Subject) || !audOK || c.Role != "authenticated" || c.Expires <= now || c.NotBefore > now {
		return "", errToken
	}
	return c.Subject, nil
}
func (v *verifier) key(ctx context.Context, kid string) (signingKey, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	now := v.now()
	k, found := v.keys[kid]
	if found && now.Sub(v.loaded) < 10*time.Minute {
		return k, nil
	}
	if !v.attempted.IsZero() && now.Sub(v.attempted) < 30*time.Second {
		if now.Sub(v.loaded) >= 10*time.Minute || v.loaded.IsZero() {
			return signingKey{}, errKeys
		}
		return signingKey{}, errToken
	}
	v.attempted = now
	req, e := http.NewRequestWithContext(ctx, http.MethodGet, v.issuer+"/.well-known/jwks.json", nil)
	if e != nil {
		return signingKey{}, errKeys
	}
	resp, e := v.client.Do(req)
	if e != nil {
		return signingKey{}, errKeys
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return signingKey{}, errKeys
	}
	var set struct {
		Keys []jwk `json:"keys"`
	}
	if json.NewDecoder(io.LimitReader(resp.Body, 128<<10)).Decode(&set) != nil || len(set.Keys) > 100 {
		return signingKey{}, errKeys
	}
	keys := map[string]signingKey{}
	for _, j := range set.Keys {
		pub := parseJWK(j)
		if pub != nil {
			if _, duplicate := keys[j.Kid]; duplicate {
				return signingKey{}, errKeys
			}
			keys[j.Kid] = signingKey{j.Alg, pub}
		}
	}
	if len(keys) == 0 {
		return signingKey{}, errKeys
	}
	v.keys = keys
	v.loaded = now
	k, found = keys[kid]
	if !found {
		return signingKey{}, errToken
	}
	return k, nil
}
func parseJWK(j jwk) any {
	if j.Kid == "" || (j.Use != "" && j.Use != "sig") {
		return nil
	}
	if len(j.KeyOps) > 0 {
		ok := false
		for _, op := range j.KeyOps {
			ok = ok || op == "verify"
		}
		if !ok {
			return nil
		}
	}
	dec := func(s string) []byte { b, _ := base64.RawURLEncoding.DecodeString(s); return b }
	switch {
	case j.Alg == "ES256" && j.Kty == "EC" && j.Crv == "P-256":
		xb, yb := dec(j.X), dec(j.Y)
		if len(xb) != 32 || len(yb) != 32 {
			return nil
		}
		x, y := new(big.Int).SetBytes(xb), new(big.Int).SetBytes(yb)
		if !elliptic.P256().IsOnCurve(x, y) {
			return nil
		}
		return &ecdsa.PublicKey{Curve: elliptic.P256(), X: x, Y: y}
	case j.Alg == "RS256" && j.Kty == "RSA":
		nb, eb := dec(j.N), dec(j.E)
		if len(eb) == 0 || len(eb) > 4 {
			return nil
		}
		n := new(big.Int).SetBytes(nb)
		e := new(big.Int).SetBytes(eb).Int64()
		if n.BitLen() < 2048 || n.BitLen() > 8192 || e < 3 || e > 2147483647 || e%2 == 0 {
			return nil
		}
		return &rsa.PublicKey{N: n, E: int(e)}
	}
	return nil
}
