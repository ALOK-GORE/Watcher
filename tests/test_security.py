from app.core.security import hash_password, verify_password, create_access_token

def test_password_hash_roundtrip():
    hashed = hash_password("correct horse battery staple")
    assert hashed != "correct horse battery staple"
    assert verify_password("correct horse battery staple", hashed)
    assert not verify_password("wrong password", hashed)

def test_jwt_creation():
    token = create_access_token("123")
    assert isinstance(token, str)
    assert len(token) > 20
