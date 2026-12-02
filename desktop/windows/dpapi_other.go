//go:build !windows

package main

import "errors"

func dpapiProtect(_ []byte) ([]byte, error) {
	return nil, errors.New("dpapi is only supported on windows")
}

func dpapiUnprotect(_ []byte) ([]byte, error) {
	return nil, errors.New("dpapi is only supported on windows")
}
