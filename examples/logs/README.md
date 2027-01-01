# Logs Example

This example exists primarily to test the following documentation:

* [`lando logs`](https://docs.lando.dev/cli/logs.html)

See the [Landofiles](https://docs.lando.dev/config/lando.html) in this directory for the exact magicks.

## Start up tests

```bash
# Should start successfully
lando poweroff
lando start
```

## Verification commands

Run the following commands to verify things work as expected

```bash
# Should return logs without error
lando logs

# Should return only logs for the specified service
lando logs -s web2 | grep web2_1
if lando logs -s web2 | grep -wE "web_1|web3_1|web4_1"; then exit 1; fi
lando logs --service web2 | grep web2_1
if lando logs --service web2 | grep -wE "web_1|web3_1|web4_1"; then exit 1; fi
lando logs -s web3 | grep web3_1
if lando logs -s web3 | grep -wE "web_1|web2_1|web4_1"; then exit 1; fi
lando logs --service web3 | grep web3_1
if lando logs --service web3 | grep -wE "web_1|web2_1|web4_1"; then exit 1; fi
lando logs --service web4 | grep web4_1
if lando logs --service web4 | grep -wE "web_1|web2_1|web3_1"; then exit 1; fi
```

## Destroy tests

```bash
# Should destroy successfully
lando destroy -y
lando poweroff
```
