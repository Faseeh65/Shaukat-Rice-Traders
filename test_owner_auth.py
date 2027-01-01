import unittest
from unittest.mock import patch
import owner_auth


class OwnerAuth(unittest.TestCase):
    def setUp(self):
        self.api = self.enterContext(patch("owner_auth._request"))
        self.uid = "00000000-0000-4000-8000-000000000001"
        self.user = {"id": self.uid, "email_confirmed_at": "2026-12-30"}
        self.login = {"access_token": "temporary", "user": self.user}

    def test_requires_admin_rpc(self):
        for allowed in (True, False, None):
            self.api.side_effect = [self.login, allowed, None]
            self.assertEqual(owner_auth.authenticate("a@example.test","pw"), self.uid if allowed else None)
            self.api.assert_called_with("POST", "/auth/v1/logout?scope=local", token="temporary")

    def test_change_requires_same_owner(self):
        self.api.side_effect = [self.login, None]
        self.assertIsNone(owner_auth.authenticate("a@example.test","pw",owner="different",new_password="long password"))
        self.api.side_effect = [self.login, True, self.user, None]
        self.assertEqual(owner_auth.authenticate("a@example.test","pw",owner=self.uid,new_password="long password"),self.uid)
        self.assertEqual(self.api.call_args_list[-2].args[:2], ("PUT","/auth/v1/user"))

    def test_mfa_and_unconfirmed_are_denied(self):
        for updates in ({"email_confirmed_at":None}, {"factors":[{"status":"verified"}]}):
            self.api.side_effect = [dict(self.login,user={**self.user,**updates}), None]
            self.assertIsNone(owner_auth.authenticate("a@example.test","pw"))
